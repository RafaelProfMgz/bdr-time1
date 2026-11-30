data "aws_iam_policy_document" "ecs_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

# ---------- API NestJS ----------
resource "aws_iam_role" "nest_execution" {
  name               = "${var.name}-nest-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

resource "aws_iam_role_policy_attachment" "nest_execution_managed" {
  role       = aws_iam_role.nest_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

data "aws_iam_policy_document" "nest_execution_secrets" {
  statement {
    actions = ["secretsmanager:GetSecretValue"]
    resources = compact([
      var.db_app_password_arn,
      var.meili_search_key_arn,
      var.firebase_credentials_arn,
    ])
  }
}

resource "aws_iam_role_policy" "nest_execution_secrets" {
  name   = "read-app-secrets"
  role   = aws_iam_role.nest_execution.id
  policy = data.aws_iam_policy_document.nest_execution_secrets.json
}

resource "aws_iam_role" "nest_task" {
  name               = "${var.name}-nest-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

data "aws_iam_policy_document" "nest_task" {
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
}

resource "aws_iam_role_policy" "nest_task" {
  name   = "nest-access"
  role   = aws_iam_role.nest_task.id
  policy = data.aws_iam_policy_document.nest_task.json
}

# ---------- Ranking: sem segredo e sem permissão de dados ----------
# A execution role só puxa a imagem e grava logs. Não há task role.
resource "aws_iam_role" "similaridade_execution" {
  name               = "${var.name}-similaridade-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
}

resource "aws_iam_role_policy_attachment" "similaridade_execution_managed" {
  role       = aws_iam_role.similaridade_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}
