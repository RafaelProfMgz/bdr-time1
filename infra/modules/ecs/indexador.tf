# Indexador do Meilisearch: tarefa agendada no EventBridge Scheduler, não um serviço.
# Cada disparo roda `--uma-vez` (processa o que está pendente e sai). A trava consultiva do
# próprio indexador no Postgres (pg_try_advisory_lock) garante uma instância por vez: um disparo
# que encontra outro em andamento sai com 0 sem indexar. Por isso o agendamento não tenta de novo
# (o próximo disparo faz isso) e um lote mais longo que o intervalo não duplica trabalho.

resource "aws_ecs_task_definition" "indexador" {
  family                   = "${var.name}-indexador"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.indexador_cpu
  memory                   = var.indexador_memory
  execution_role_arn       = aws_iam_role.execution["indexador"].arn
  skip_destroy             = true

  runtime_platform {
    cpu_architecture        = var.cpu_architecture
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([{
    name      = "indexador"
    image     = var.indexador_image
    essential = true
    # O ENTRYPOINT da imagem é `node dist/main.js`; o comando entra como argumentos.
    command = ["--uma-vez"]
    environment = concat(local.environment_indexador, [
      { name = "MEILI_URL", value = local.meili_url },
      { name = "MEILI_INDEX", value = var.meili_index },
    ])
    secrets = local.secrets_indexador
    logConfiguration = {
      logDriver = "awslogs"
      options   = merge(local.log_options, { awslogs-stream-prefix = "indexador" })
    }
  }])
}

data "aws_iam_policy_document" "scheduler_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "indexador_scheduler" {
  name               = "${var.name}-indexador-scheduler"
  assume_role_policy = data.aws_iam_policy_document.scheduler_assume.json
}

data "aws_iam_policy_document" "indexador_scheduler" {
  statement {
    actions   = ["ecs:RunTask"]
    resources = ["${aws_ecs_task_definition.indexador.arn_without_revision}:*"]
    condition {
      test     = "ArnEquals"
      variable = "ecs:cluster"
      values   = [aws_ecs_cluster.this.arn]
    }
  }
  statement {
    actions   = ["iam:PassRole"]
    resources = [aws_iam_role.execution["indexador"].arn]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy" "indexador_scheduler" {
  name   = "run-indexador"
  role   = aws_iam_role.indexador_scheduler.id
  policy = data.aws_iam_policy_document.indexador_scheduler.json
}

resource "aws_scheduler_schedule" "indexador" {
  name        = "${var.name}-indexador"
  description = "Indexa no Meilisearch o que mudou no Postgres (indexador --uma-vez)"
  state       = var.indexador_agendamento_ativo ? "ENABLED" : "DISABLED"

  schedule_expression = var.indexador_intervalo_minutos == 1 ? "rate(1 minute)" : "rate(${var.indexador_intervalo_minutos} minutes)"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_ecs_cluster.this.arn
    role_arn = aws_iam_role.indexador_scheduler.arn

    ecs_parameters {
      task_definition_arn = aws_ecs_task_definition.indexador.arn_without_revision
      task_count          = 1

      # Uma execução interrompida pelo Spot é refeita pelo próximo disparo.
      capacity_provider_strategy {
        capacity_provider = "FARGATE_SPOT"
        weight            = 1
      }

      network_configuration {
        subnets          = local.subnets
        security_groups  = [var.indexador_sg_id]
        assign_public_ip = true
      }
    }

    retry_policy {
      maximum_retry_attempts       = 0
      maximum_event_age_in_seconds = 60
    }
  }

  depends_on = [aws_ecs_cluster_capacity_providers.this]
}
