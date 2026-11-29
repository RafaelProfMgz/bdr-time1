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
variable "db_app_user" { type = string }
variable "db_app_password_arn" { type = string }
variable "private_subnet_ids" { type = list(string) }
variable "meili_sg_id" { type = string }
variable "efs_sg_id" { type = string }

variable "meili_image" {
  description = "Imagem do Meilisearch espelhada no ECR, ex.: <conta>.dkr.ecr.../traco-hml-meilisearch:v1.58.0"
  type        = string
}
variable "meili_index" {
  type    = string
  default = "traco_itens"
}
variable "meili_master_key_arn" { type = string }
variable "meili_search_key_arn" { type = string }
variable "meili_index_key_arn" { type = string }

variable "firebase_project_id" { type = string }
variable "firebase_credentials_arn" {
  description = "Vazio = sem service account (o token é validado só pela assinatura)."
  type        = string
  default     = ""
}

variable "whisper_model" {
  type    = string
  default = "base"
}

variable "bucket_name" { type = string }
variable "bucket_arn" { type = string }
variable "queue_url" { type = string }
variable "queue_arn" { type = string }

variable "api_cpu" {
  type    = number
  default = 1024
}

variable "api_memory" {
  description = "A transcrição de áudio (faster-whisper) roda na API; 2 GB cobre o modelo base."
  type        = number
  default     = 2048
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

variable "indexador_cpu" {
  type    = number
  default = 256
}

variable "indexador_memory" {
  type    = number
  default = 512
}

variable "meili_cpu" {
  type    = number
  default = 512
}

variable "meili_memory" {
  type    = number
  default = 1024
}

variable "service_discovery_namespace" {
  description = "Namespace DNS privado da Cloud Map (ex.: traco-hml.local), criado pela CLI"
  type        = string
}

variable "meili_registry_arn" {
  description = "ARN do serviço 'meili' na Cloud Map, criado pela CLI"
  type        = string
}
