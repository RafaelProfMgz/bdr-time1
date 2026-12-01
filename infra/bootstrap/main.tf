# Cria o bucket S3 que guarda o state do Terraform e a role OIDC do deploy pelo GitHub Actions.
# Rodar uma vez por conta AWS (e de novo quando a role mudar). O state deste bootstrap fica local.

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
}

provider "aws" {
  region = var.aws_region
}

variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "state_bucket_name" {
  description = "Nome globalmente único, ex.: traco-tfstate-<id da conta>"
  type        = string
}

resource "aws_s3_bucket" "state" {
  bucket = var.state_bucket_name

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

variable "github_oidc_provider_arn" {
  description = "ARN do provider OIDC do GitHub, se a conta já tiver um. Vazio = criar."
  type        = string
  default     = ""
}

variable "github_sub_sufixo" {
  description = "Opcional: \":ref:refs/heads/main\" depois de incluir o claim ref no sub (infra/RUNBOOK-NEST.md)."
  type        = string
  default     = ""
}

# Role do deploy pelo GitHub Actions (.github/workflows/deploy-backend.yml).
module "github_oidc" {
  source            = "../modules/github-oidc"
  aws_region        = var.aws_region
  state_bucket      = aws_s3_bucket.state.bucket
  oidc_provider_arn = var.github_oidc_provider_arn
  sub_sufixo        = var.github_sub_sufixo
}

output "state_bucket" {
  value = aws_s3_bucket.state.bucket
}

output "github_deploy_role_arn" {
  value = module.github_oidc.role_arn
}
