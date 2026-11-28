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
