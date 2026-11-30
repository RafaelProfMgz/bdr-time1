variable "name" { type = string }
variable "app_env" { type = string }
variable "aws_region" { type = string }

variable "cluster_name" { type = string }
variable "vpc_id" { type = string }
variable "public_subnet_ids" {
  type = list(string)
  validation {
    condition     = length(var.public_subnet_ids) == 2
    error_message = "São necessárias exatamente duas subnets, uma por zona de disponibilidade."
  }
}
variable "alb_sg_id" { type = string }
variable "rds_sg_id" {
  description = "Security group do RDS. A API NestJS só abre conexão para ele na porta 5432."
  type        = string
}
variable "meili_sg_id" {
  description = "Security group do Meilisearch. A API NestJS só abre conexão para ele na porta 7700."
  type        = string
}
variable "cidrs_teste" {
  description = "CIDRs autorizados a usar o cabeçalho X-Traco-Backend: nest. Vazio: nenhuma regra de teste."
  type        = list(string)
  default     = []
}

variable "listener_arn" {
  description = "Listener do ALB existente que atende o tráfego da API (HTTPS quando há certificado, senão HTTP)."
  type        = string
}
variable "legacy_target_group_arn" { type = string }

variable "listener_habilitado" {
  description = "Autoriza a regra que encaminha uma fração do tráfego para a API NestJS. A regra só existe também com peso_trafego > 0."
  type        = bool
  default     = false
}
variable "peso_trafego" {
  description = "Percentual do tráfego (0 a 100) enviado ao NestJS quando listener_habilitado = true."
  type        = number
  default     = 0
  validation {
    condition     = var.peso_trafego >= 0 && var.peso_trafego <= 100 && floor(var.peso_trafego) == var.peso_trafego
    error_message = "peso_trafego deve ser um inteiro entre 0 e 100."
  }
}

variable "cors_origins" { type = list(string) }
variable "db_host" { type = string }
variable "db_port" { type = number }
variable "db_name" { type = string }
variable "db_user" { type = string }
variable "db_app_user" { type = string }
variable "db_app_password_arn" { type = string }
variable "db_pool_max" {
  description = "Conexões por tarefa. O RDS precisa comportar a soma dos pools de todas as réplicas."
  type        = number
  default     = 5
}

variable "meili_url" { type = string }
variable "meili_index" { type = string }
variable "meili_search_key_arn" { type = string }

variable "firebase_project_id" { type = string }
variable "firebase_credentials_arn" {
  type    = string
  default = ""
}

variable "bucket_name" { type = string }
variable "bucket_arn" { type = string }
variable "queue_url" { type = string }
variable "queue_arn" { type = string }

variable "service_discovery_namespace" { type = string }
variable "similaridade_registry_arn" {
  description = "ARN do serviço 'similaridade' na Cloud Map, criado pela CLI (ver RUNBOOK-NEST.md)."
  type        = string
}

variable "nest_image" {
  description = "Imagem completa da API NestJS, referenciada pelo SHA do commit."
  type        = string
}
variable "similaridade_image" {
  description = "Imagem completa do ranking, referenciada pelo SHA do commit."
  type        = string
}

variable "nest_cpu" {
  type    = number
  default = 512
}
variable "nest_memory" {
  type    = number
  default = 1024
}
variable "nest_desired_count" {
  type    = number
  default = 2
  validation {
    condition     = var.nest_desired_count >= 2
    error_message = "A API NestJS exige pelo menos duas tarefas."
  }
}
variable "nest_stop_timeout" {
  description = "Segundos entre SIGTERM e SIGKILL na API (máximo do Fargate: 120)."
  type        = number
  default     = 60
}
variable "nest_alb_health_path" {
  description = "Sonda do ALB. /health/ready tira do rodízio a tarefa que perdeu o banco; com todas fora, o ALB volta a enviar a todas."
  type        = string
  default     = "/health/ready"
}

variable "similaridade_cpu" {
  type    = number
  default = 512
}
variable "similaridade_memory" {
  type    = number
  default = 1024
}
variable "similaridade_desired_count" {
  type    = number
  default = 2
  validation {
    condition     = var.similaridade_desired_count >= 2
    error_message = "O ranking exige pelo menos duas tarefas."
  }
}
variable "similaridade_stop_timeout" {
  type    = number
  default = 30
}

variable "log_retention_days" {
  description = "Mesma retenção do grupo de logs do legado (modules/ecs)."
  type        = number
  default     = 30
}
