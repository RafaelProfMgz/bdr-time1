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

  # Sem default_tags: o usuário de deploy (conta compartilhada) não tem permissão de tag em
  # vários serviços (ex.: ecr:TagResource). Os recursos se identificam pelo prefixo traco-hml-.
  #
  # A tag de custo projeto=traco foi posta à mão (infra/README-ADMIN.md). O Terraform ignora a chave para
  # não apagá-la num apply e não exigir permissão de tag.
  ignore_tags {
    keys = ["projeto"]
  }
}
