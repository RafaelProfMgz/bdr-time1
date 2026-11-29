variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "environment" {
  type    = string
  default = "hml"
}

variable "project" {
  type    = string
  default = "traco"
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "image_tag" {
  description = "Tag da imagem no ECR (hash curto do commit). Definida pelo scripts/deploy-backend.sh."
  type        = string
  default     = "bootstrap"
}

variable "documents_bucket_name" {
  description = "Nome globalmente único do bucket de documentos"
  type        = string
}

variable "cors_origins" {
  description = "Origens do front (Vercel) autorizadas na API e no bucket"
  type        = list(string)
}

variable "certificate_arn" {
  description = "Certificado ACM do domínio da API. Vazio = ALB só em HTTP (apenas teste)."
  type        = string
  default     = ""
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_deletion_protection" {
  type    = bool
  default = true
}

variable "meili_version" {
  description = "Tag da imagem getmeili/meilisearch (a mesma do docker-compose.yml)"
  type        = string
  default     = "v1.58.0"
}

variable "firebase_project_id" {
  type = string
}

variable "firebase_credentials_secret_arn" {
  description = <<-EOT
    Opcional. ARN de um segredo com o JSON da service account do Firebase. Sem ele a API valida
    o token pela assinatura, mas não barra sessão revogada nem conta desativada. Criar com:
    aws secretsmanager create-secret --name traco-hml/firebase-credentials --secret-string file://chave.json
  EOT
  type        = string
  default     = ""
}

variable "service_discovery_namespace" {
  description = "Namespace DNS privado da Cloud Map, criado pela CLI (ver modules/ecs/meili.tf)"
  type        = string
  default     = "traco-hml.local"
}

variable "meili_registry_arn" {
  description = "ARN do serviço 'meili' na Cloud Map, criado pela CLI (ver modules/ecs/meili.tf)"
  type        = string
}
