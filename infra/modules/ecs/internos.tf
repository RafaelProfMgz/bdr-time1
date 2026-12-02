# Serviços Python privados: similaridade (ranking) e processamento (PDF, planilhas, texto).
# Sem ALB. Endereço interno pela Cloud Map (serviços criados pela CLI, como o do Meilisearch).
# Os security groups aceitam só a API e o worker. Nenhum dos dois tem task role: não acessam
# banco, S3, SQS nem segredos.

resource "aws_cloudwatch_log_group" "similaridade" {
  name              = "/ecs/${var.name}-similaridade"
  retention_in_days = 30
}

resource "aws_cloudwatch_log_group" "processamento" {
  name              = "/ecs/${var.name}-processamento"
  retention_in_days = 30
}

resource "aws_ecs_task_definition" "similaridade" {
  family                   = "${var.name}-similaridade"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.similaridade_cpu
  memory                   = var.similaridade_memory
  execution_role_arn       = aws_iam_role.execution["similaridade"].arn
  skip_destroy             = true

  runtime_platform {
    cpu_architecture        = var.cpu_architecture
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([{
    name         = "similaridade"
    image        = var.similaridade_image
    essential    = true
    stopTimeout  = 30
    portMappings = [{ containerPort = 8001, protocol = "tcp" }]
    healthCheck = {
      command     = ["CMD", "python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8001/health', timeout=3).status == 200 else 1)"]
      interval    = 15
      timeout     = 5
      retries     = 3
      startPeriod = 15
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.similaridade.name
        awslogs-region        = var.aws_region
        awslogs-stream-prefix = "similaridade"
      }
    }
  }])
}

resource "aws_ecs_service" "similaridade" {
  name            = "${var.name}-similaridade"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.similaridade.arn
  desired_count   = var.similaridade_desired_count

  # Com mais de uma tarefa, a primeira fica em FARGATE e as demais em FARGATE_SPOT.
  capacity_provider_strategy {
    capacity_provider = "FARGATE"
    base              = var.similaridade_desired_count > 1 ? 1 : 0
    weight            = 0
  }
  capacity_provider_strategy {
    capacity_provider = "FARGATE_SPOT"
    weight            = 1
  }
  force_new_deployment = true

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = local.subnets
    security_groups  = [var.similaridade_sg_id]
    assign_public_ip = true # sem NAT: IP público só para puxar a imagem do ECR
  }

  service_registries {
    registry_arn = var.similaridade_registry_arn
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_ecs_cluster_capacity_providers.this]
}

# Leitura de PDF, planilhas e texto do pedido. A transcrição de áudio é do Amazon Transcribe, chamado pela API.
resource "aws_ecs_task_definition" "processamento" {
  family                   = "${var.name}-processamento"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.processamento_cpu
  memory                   = var.processamento_memory
  execution_role_arn       = aws_iam_role.execution["processamento"].arn
  skip_destroy             = true

  runtime_platform {
    cpu_architecture        = var.cpu_architecture
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([{
    name         = "processamento"
    image        = var.processamento_image
    essential    = true
    stopTimeout  = var.processamento_stop_timeout
    portMappings = [{ containerPort = 8002, protocol = "tcp" }]
    healthCheck = {
      command     = ["CMD", "python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8002/health', timeout=3).status == 200 else 1)"]
      interval    = 15
      timeout     = 5
      retries     = 3
      startPeriod = 30
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.processamento.name
        awslogs-region        = var.aws_region
        awslogs-stream-prefix = "processamento"
      }
    }
  }])
}

resource "aws_ecs_service" "processamento" {
  name            = "${var.name}-processamento"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.processamento.arn
  desired_count   = var.processamento_desired_count

  # Com mais de uma tarefa, a primeira fica em FARGATE e as demais em FARGATE_SPOT.
  capacity_provider_strategy {
    capacity_provider = "FARGATE"
    base              = var.processamento_desired_count > 1 ? 1 : 0
    weight            = 0
  }
  capacity_provider_strategy {
    capacity_provider = "FARGATE_SPOT"
    weight            = 1
  }
  force_new_deployment = true

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = local.subnets
    security_groups  = [var.processamento_sg_id]
    assign_public_ip = true
  }

  service_registries {
    registry_arn = var.processamento_registry_arn
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_ecs_cluster_capacity_providers.this]
}
