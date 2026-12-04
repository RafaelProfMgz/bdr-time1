data "aws_iam_policy_document" "ecs_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

data "aws_caller_identity" "current" {}

# ---------- Execution roles: uma por serviço ----------
# Cada role puxa a imagem, grava logs e lê só os segredos que o seu contêiner recebe.
# similaridade e processamento não recebem segredo nenhum.
locals {
  execution_roles = toset(["api", "worker", "indexador", "migrate", "meili", "similaridade", "processamento"])

  segredos_por_servico = {
    api       = compact([var.db_app_password_arn, var.meili_search_key_arn, var.firebase_credentials_arn])
    worker    = [var.db_app_password_arn]
    indexador = [var.db_indexador_password_arn, var.meili_index_key_arn]
    migrate   = [var.db_master_secret_arn, var.db_app_password_arn, var.db_indexador_password_arn]
    meili     = [var.meili_master_key_arn]
  }
}

resource "aws_iam_role" "execution" {
  for_each           = local.execution_roles
  name               = "${var.name}-${each.key}-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

resource "aws_iam_role_policy_attachment" "execution_managed" {
  for_each   = local.execution_roles
  role       = aws_iam_role.execution[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

data "aws_iam_policy_document" "execution_secrets" {
  for_each = toset(keys(local.segredos_por_servico))

  statement {
    actions   = ["secretsmanager:GetSecretValue"]
    resources = local.segredos_por_servico[each.key]
  }
}

resource "aws_iam_role_policy" "execution_secrets" {
  for_each = toset(keys(local.segredos_por_servico))
  name     = "read-app-secrets"
  role     = aws_iam_role.execution[each.key].id
  policy   = data.aws_iam_policy_document.execution_secrets[each.key].json
}

# ---------- Task role da API: documentos, fila, Bedrock e Transcribe ----------
resource "aws_iam_role" "api" {
  name               = "${var.name}-api-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

locals {
  # us.amazon.nova-2-lite-v1:0 é um perfil de inferência entre regiões; a chamada também
  # autoriza o modelo de base (amazon.nova-2-lite-v1:0) nas regiões do perfil.
  bedrock_modelo_base = replace(var.bedrock_modelo, "/^[a-z]+\\./", "")
}

data "aws_iam_policy_document" "api" {
  statement {
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${var.bucket_arn}/*"]
  }
  statement {
    actions   = ["s3:ListBucket"]
    resources = [var.bucket_arn]
  }
  statement {
    actions   = ["sqs:SendMessage", "sqs:GetQueueAttributes"]
    resources = [var.queue_arn]
  }
  # Só a API chama o Bedrock (Converse).
  statement {
    actions = ["bedrock:InvokeModel"]
    resources = [
      "arn:aws:bedrock:${var.aws_region}:${data.aws_caller_identity.current.account_id}:inference-profile/${var.bedrock_modelo}",
      "arn:aws:bedrock:*::foundation-model/${local.bedrock_modelo_base}",
    ]
  }
  # Só a API transcreve áudio (Amazon Transcribe Streaming, HTTP/2). A ação não aceita restrição por recurso.
  statement {
    actions   = ["transcribe:StartStreamTranscription"]
    resources = ["*"]
  }
  # Central administrativa, só leitura: custo (Cost Explorer) e métricas (CloudWatch). Nenhuma das
  # ações aceita restrição por recurso. Ver infra/README-ADMIN.md.
  statement {
    actions   = ["ce:GetCostAndUsage", "ce:GetCostForecast", "cloudwatch:GetMetricData"]
    resources = ["*"]
  }
  dynamic "statement" {
    for_each = var.dlq_arn == "" ? [] : [var.dlq_arn]
    content {
      actions   = ["sqs:GetQueueAttributes"]
      resources = [statement.value]
    }
  }
}

resource "aws_iam_role_policy" "api" {
  name   = "api-access"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api.json
}

# ---------- Task role do worker: documentos e fila ----------
resource "aws_iam_role" "worker" {
  name               = "${var.name}-worker-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

data "aws_iam_policy_document" "worker" {
  statement {
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${var.bucket_arn}/*"]
  }
  statement {
    actions = [
      "sqs:ReceiveMessage",
      "sqs:DeleteMessage",
      "sqs:ChangeMessageVisibility",
      "sqs:GetQueueAttributes",
    ]
    resources = [var.queue_arn]
  }
}

resource "aws_iam_role_policy" "worker" {
  name   = "worker-access"
  role   = aws_iam_role.worker.id
  policy = data.aws_iam_policy_document.worker.json
}

# ---------- Task role do Meilisearch: montar o EFS pelo ponto de acesso ----------
resource "aws_iam_role" "meili" {
  name               = "${var.name}-meili-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

data "aws_iam_policy_document" "meili" {
  statement {
    actions   = ["elasticfilesystem:ClientMount", "elasticfilesystem:ClientWrite"]
    resources = [aws_efs_file_system.meili.arn]
    condition {
      test     = "StringEquals"
      variable = "elasticfilesystem:AccessPointArn"
      values   = [aws_efs_access_point.meili.arn]
    }
  }
}

resource "aws_iam_role_policy" "meili" {
  name   = "meili-efs"
  role   = aws_iam_role.meili.id
  policy = data.aws_iam_policy_document.meili.json
}

# Indexador, migrate, similaridade e processamento não têm task role: o indexador e a migração
# só falam com o banco e o Meilisearch por rede, e os dois serviços Python não acessam dados.
