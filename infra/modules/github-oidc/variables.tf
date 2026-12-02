variable "aws_region" {
  type = string
}

variable "nome" {
  description = "Prefixo dos recursos do ambiente (o local.name do envs/hml)."
  type        = string
  default     = "traco-hml"
}

variable "sub_prefixo" {
  description = <<-EOT
    Início do claim `sub` do token OIDC do repositório. O repositório usa subject imutável
    (repo:DONO@ID-DO-DONO/REPO@ID-DO-REPO); o valor é o `sub_claim_prefix` de
    gh api repos/RafaelProfMgz/traco-time/actions/oidc/customization/sub
  EOT
  type        = string
  default     = "repo:RafaelProfMgz@154349177/traco-time@1475095887"
  validation {
    condition     = can(regex("^repo:[^:/]+/[^:]+$", var.sub_prefixo))
    error_message = "sub_prefixo deve ter o formato repo:DONO[@ID]/REPO[@ID]."
  }
}

variable "sub_sufixo" {
  description = <<-EOT
    O que vem depois de `:environment:<ambiente>` no `sub`. Vazio no formato padrão. Com o claim
    `ref` incluído na personalização do `sub` do repositório (opcional, ver infra/RUNBOOK-NEST.md),
    use ":ref:refs/heads/main".
  EOT
  type        = string
  default     = ""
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
