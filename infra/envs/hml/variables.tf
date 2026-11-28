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
  description = "Tag da imagem do backend no ECR, definida pelo script de deploy."
  type        = string
  default     = "bootstrap"
}

variable "frontend_image_tag" {
  description = "Tag da imagem do frontend no ECR. Vazio mantém somente o backend."
  type        = string
  default     = ""
}

variable "worker_desired_count" {
  description = "Número de tarefas do worker de extração."
  type        = number
  default     = 0
}

variable "documents_bucket_name" {
  description = "Nome globalmente único do bucket de documentos"
  type        = string
}

variable "cors_origins" {
  description = "Origens adicionais autorizadas na API e no bucket."
  type        = list(string)
  default     = ["http://localhost:3000"]
}

variable "certificate_arn" {
  description = "Certificado ACM do domínio público. Vazio = ALB só em HTTP (apenas teste)."
  type        = string
  default     = ""
}

variable "public_domain" {
  description = "Domínio público coberto pelo certificado ACM e apontado para o ALB."
  type        = string
  default     = ""

  validation {
    condition     = (var.public_domain == "") == (var.certificate_arn == "")
    error_message = "Configure public_domain e certificate_arn juntos para habilitar HTTPS."
  }
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_deletion_protection" {
  type    = bool
  default = true
}
