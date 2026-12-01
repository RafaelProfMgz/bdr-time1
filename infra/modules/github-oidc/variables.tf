variable "aws_region" {
  type = string
}

variable "nome" {
  description = "Prefixo dos recursos do ambiente (o local.name do envs/hml)."
  type        = string
  default     = "traco-hml"
}

variable "repositorio" {
  description = "Repositório do GitHub, dono/nome."
  type        = string
  default     = "RafaelProfMgz/traco-time"
}

variable "ambiente_github" {
  description = "Environment do GitHub que pode assumir a role."
  type        = string
  default     = "producao"
}

variable "role_name" {
  type    = string
  default = "traco-hml-github-deploy"
}

variable "oidc_provider_arn" {
  description = "ARN do provider OIDC do GitHub já existente na conta. Vazio = criar."
  type        = string
  default     = ""
}

variable "state_bucket" {
  description = "Bucket do state do Terraform (o do bootstrap)."
  type        = string
}

variable "state_key" {
  description = "Chave do state do envs/hml no bucket (a do backend.hcl)."
  type        = string
  default     = "hml/terraform.tfstate"
}

variable "repositorios_ecr" {
  description = "Sufixos dos repositórios ECR em que o deploy publica."
  type        = list(string)
  default     = ["api", "indexador", "similaridade", "processamento", "migrate"]
}
