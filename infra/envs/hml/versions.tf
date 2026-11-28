terraform {
  required_version = ">= 1.10"

  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }

  # Configuração parcial: os valores ficam em backend.hcl (fora do Git).
  # terraform init -backend-config=backend.hcl
  backend "s3" {}
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Projeto  = "bdr-hackalucas"
      Ambiente = var.environment
      Gerencia = "terraform"
    }
  }
}
