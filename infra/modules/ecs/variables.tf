variable "name" { type = string }
variable "aws_region" { type = string }

variable "image" {
  description = "Imagem completa, ex.: <conta>.dkr.ecr.us-east-1.amazonaws.com/traco-hml-backend:abc1234"
  type        = string
}

variable "vpc_id" { type = string }
variable "public_subnet_ids" { type = list(string) }
variable "alb_sg_id" { type = string }
variable "ecs_sg_id" { type = string }
variable "frontend_sg_id" { type = string }

variable "frontend_image" {
  description = "Imagem completa do frontend. Vazio desabilita o serviço."
  type        = string
  default     = ""
}

variable "certificate_arn" {
  description = "Certificado ACM do domínio da API. Vazio = só HTTP (apenas para teste inicial)."
  type        = string
  default     = ""
}

variable "cors_origins" { type = list(string) }

variable "db_host" { type = string }
variable "db_port" { type = number }
variable "db_name" { type = string }
variable "db_user" { type = string }
variable "db_master_secret_arn" { type = string }
variable "jwt_secret_arn" { type = string }

variable "bucket_name" { type = string }
variable "bucket_arn" { type = string }
variable "queue_url" { type = string }
variable "queue_arn" { type = string }

variable "api_cpu" {
  type    = number
  default = 512
}

variable "api_memory" {
  type    = number
  default = 1024
}

variable "worker_cpu" {
  type    = number
  default = 512
}

variable "worker_memory" {
  type    = number
  default = 1024
}

variable "api_desired_count" {
  type    = number
  default = 1
}

variable "worker_desired_count" {
  type    = number
  default = 1
}
