# Role que o workflow .github/workflows/deploy-backend.yml assume por OIDC, sem chave de acesso.
# Só o environment do GitHub `ambiente_github` deste repositório a assume. A trust policy não vê a
# branch: quem limita o environment à `main` é a regra "Deployment branches" dele, que tem de
# existir antes desta role (infra/RUNBOOK-NEST.md).
#
# Cobre o deploy de imagem: publicar no ECR, o plan completo do envs/hml (leitura), o apply que só
# troca task definitions e serviços ECS, a tarefa `migrate` e a espera dos serviços. Mudança de
# rede, IAM, RDS, S3, fila ou segredo fica de fora de propósito: o script recusa esse plano no CI e
# ela é aplicada à mão (infra/RUNBOOK-NEST.md). Criar role IAM pelo CI daria a ele poder de
# administrador da conta.

data "aws_caller_identity" "current" {}

locals {
  conta  = data.aws_caller_identity.current.account_id
  regiao = var.aws_region
  nome   = var.nome
  oidc   = "token.actions.githubusercontent.com"

  provider_arn = var.oidc_provider_arn != "" ? var.oidc_provider_arn : aws_iam_openid_connect_provider.github[0].arn

  ecs     = "arn:aws:ecs:${local.regiao}:${local.conta}"
  cluster = "${local.ecs}:cluster/${local.nome}"
}

# Um por conta e URL. Numa conta que já tem o provider do GitHub, passe o ARN em oidc_provider_arn.
resource "aws_iam_openid_connect_provider" "github" {
  count          = var.oidc_provider_arn == "" ? 1 : 0
  url            = "https://${local.oidc}"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [local.provider_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "${local.oidc}:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "${local.oidc}:sub"
      values   = ["${var.sub_prefixo}:environment:${var.ambiente_github}${var.sub_sufixo}"]
    }
  }
}

resource "aws_iam_role" "deploy" {
  name                 = var.role_name
  assume_role_policy   = data.aws_iam_policy_document.assume.json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "deploy" {
  statement {
    sid       = "StateLista"
    actions   = ["s3:ListBucket"]
    resources = ["arn:aws:s3:::${var.state_bucket}"]
    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = [var.state_key, "${var.state_key}.tflock"]
    }
  }

  statement {
    sid       = "StateObjetos"
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["arn:aws:s3:::${var.state_bucket}/${var.state_key}", "arn:aws:s3:::${var.state_bucket}/${var.state_key}.tflock"]
  }

  statement {
    sid       = "StateTrava"
    actions   = ["s3:DeleteObject"]
    resources = ["arn:aws:s3:::${var.state_bucket}/${var.state_key}.tflock"]
  }

  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "EcrPublicar"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:DescribeImages",
      "ecr:DescribeRepositories",
      "ecr:GetDownloadUrlForLayer",
      "ecr:GetLifecyclePolicy",
      "ecr:GetRepositoryPolicy",
      "ecr:InitiateLayerUpload",
      "ecr:ListTagsForResource",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = [for r in var.repositorios_ecr : "arn:aws:ecr:${local.regiao}:${local.conta}:repository/${local.nome}-${r}"]
  }

  statement {
    sid       = "EcrLeituraMeili"
    actions   = ["ecr:DescribeRepositories", "ecr:GetLifecyclePolicy", "ecr:GetRepositoryPolicy", "ecr:ListTagsForResource"]
    resources = ["arn:aws:ecr:${local.regiao}:${local.conta}:repository/${local.nome}-meilisearch"]
  }

  # Estas ações do ECS não aceitam recurso específico.
  statement {
    sid = "EcsTaskDefinitions"
    actions = [
      "ecs:DeregisterTaskDefinition",
      "ecs:DescribeTaskDefinition",
      "ecs:RegisterTaskDefinition",
    ]
    resources = ["*"]
  }

  statement {
    sid       = "EcsServicos"
    actions   = ["ecs:DescribeServices", "ecs:UpdateService"]
    resources = ["${local.ecs}:service/${local.nome}/*"]
  }

  statement {
    sid       = "EcsCluster"
    actions   = ["ecs:DescribeClusters", "ecs:ListTagsForResource"]
    resources = [local.cluster, "${local.ecs}:service/${local.nome}/*", "${local.ecs}:task-definition/${local.nome}-*:*"]
  }

  statement {
    sid       = "EcsMigrate"
    actions   = ["ecs:RunTask"]
    resources = ["${local.ecs}:task-definition/${local.nome}-migrate:*"]
    condition {
      test     = "ArnEquals"
      variable = "ecs:cluster"
      values   = [local.cluster]
    }
  }

  statement {
    sid       = "EcsTarefas"
    actions   = ["ecs:DescribeTasks"]
    resources = ["${local.ecs}:task/${local.nome}/*"]
  }

  # RegisterTaskDefinition e RunTask passam as roles das tarefas.
  statement {
    sid     = "PassarRolesDasTarefas"
    actions = ["iam:PassRole"]
    resources = [
      "arn:aws:iam::${local.conta}:role/${local.nome}-*-execution",
      "arn:aws:iam::${local.conta}:role/${local.nome}-*-task",
    ]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }

  # ---------- Leitura para o plan (refresh do state) ----------
  # Ações de descrição sem suporte a recurso específico: só metadados, nenhum dado.
  statement {
    sid = "LeituraSemRecurso"
    actions = [
      "ec2:DescribeAvailabilityZones",
      "ec2:DescribeInternetGateways",
      "ec2:DescribeNetworkAcls",
      "ec2:DescribeNetworkInterfaces",
      "ec2:DescribeRouteTables",
      "ec2:DescribeSecurityGroupRules",
      "ec2:DescribeSecurityGroups",
      "ec2:DescribeSubnets",
      "ec2:DescribeTags",
      "ec2:DescribeVpcAttribute",
      "ec2:DescribeVpcs",
      "elasticfilesystem:DescribeAccessPoints",
      "elasticfilesystem:DescribeBackupPolicy",
      "elasticfilesystem:DescribeFileSystemPolicy",
      "elasticfilesystem:DescribeFileSystems",
      "elasticfilesystem:DescribeLifecycleConfiguration",
      "elasticfilesystem:DescribeMountTargetSecurityGroups",
      "elasticfilesystem:DescribeMountTargets",
      "elasticfilesystem:ListTagsForResource",
      "elasticloadbalancing:DescribeListenerAttributes",
      "elasticloadbalancing:DescribeListeners",
      "elasticloadbalancing:DescribeLoadBalancerAttributes",
      "elasticloadbalancing:DescribeLoadBalancers",
      "elasticloadbalancing:DescribeRules",
      "elasticloadbalancing:DescribeTags",
      "elasticloadbalancing:DescribeTargetGroupAttributes",
      "elasticloadbalancing:DescribeTargetGroups",
      "logs:DescribeLogGroups",
    ]
    resources = ["*"]
  }

  statement {
    sid       = "LeituraLogs"
    actions   = ["logs:ListTagsForResource", "logs:ListTagsLogGroup"]
    resources = ["arn:aws:logs:${local.regiao}:${local.conta}:log-group:/ecs/${local.nome}*"]
  }

  statement {
    sid     = "LeituraRds"
    actions = ["rds:DescribeDBInstances", "rds:DescribeDBSubnetGroups", "rds:ListTagsForResource"]
    resources = [
      "arn:aws:rds:${local.regiao}:${local.conta}:db:${local.nome}",
      "arn:aws:rds:${local.regiao}:${local.conta}:subgrp:${local.nome}",
    ]
  }

  # Configuração do bucket de documentos, nunca os objetos.
  statement {
    sid = "LeituraBucketDocumentos"
    actions = [
      "s3:GetAccelerateConfiguration",
      "s3:GetBucketAcl",
      "s3:GetBucketCORS",
      "s3:GetBucketLogging",
      "s3:GetBucketObjectLockConfiguration",
      "s3:GetBucketOwnershipControls",
      "s3:GetBucketPolicy",
      "s3:GetBucketPublicAccessBlock",
      "s3:GetBucketRequestPayment",
      "s3:GetBucketTagging",
      "s3:GetBucketVersioning",
      "s3:GetBucketWebsite",
      "s3:GetEncryptionConfiguration",
      "s3:GetLifecycleConfiguration",
      "s3:GetReplicationConfiguration",
    ]
    resources = ["arn:aws:s3:::${local.nome}-documentos-*"]
  }

  statement {
    sid       = "LeituraFilas"
    actions   = ["sqs:GetQueueAttributes", "sqs:ListQueueTags"]
    resources = ["arn:aws:sqs:${local.regiao}:${local.conta}:${local.nome}*"]
  }

  # O refresh de aws_secretsmanager_secret_version lê o valor. O state já guarda esses valores e
  # esta role já lê o state; não amplia o acesso.
  statement {
    sid = "LeituraSegredos"
    actions = [
      "secretsmanager:DescribeSecret",
      "secretsmanager:GetResourcePolicy",
      "secretsmanager:GetSecretValue",
      "secretsmanager:ListSecretVersionIds",
    ]
    resources = ["arn:aws:secretsmanager:${local.regiao}:${local.conta}:secret:${local.nome}/*"]
  }

  statement {
    sid = "LeituraIam"
    actions = [
      "iam:GetRole",
      "iam:GetRolePolicy",
      "iam:ListAttachedRolePolicies",
      "iam:ListRolePolicies",
    ]
    resources = ["arn:aws:iam::${local.conta}:role/${local.nome}-*"]
  }

  statement {
    sid       = "LeituraAgendamento"
    actions   = ["scheduler:GetSchedule", "scheduler:ListTagsForResource"]
    resources = ["arn:aws:scheduler:${local.regiao}:${local.conta}:schedule/default/${local.nome}-*"]
  }
}

resource "aws_iam_role_policy" "deploy" {
  name   = "deploy-backend"
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}
