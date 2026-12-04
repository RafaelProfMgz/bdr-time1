variable "name" { type = string }
variable "aws_region" { type = string }

variable "app_env" {
  description = "Valor de APP_ENV lido pelo NestJS."
  type        = string
  validation {
    condition     = contains(["hml", "production"], var.app_env)
    error_message = "app_env deve ser hml ou production (o NestJS recusa outro valor na AWS)."
  }
}

# Imagens completas, referenciadas pelo SHA do commit. O worker usa a imagem da API.
variable "api_image" {
  description = "Imagem da API NestJS (e do worker), ex.: <conta>.dkr.ecr.us-east-1.amazonaws.com/traco-hml-api:abc1234"
  type        = string
}
variable "indexador_image" { type = string }
variable "similaridade_image" { type = string }
variable "processamento_image" { type = string }
variable "migrate_image" { type = string }

variable "cpu_architecture" {
  description = "Arquitetura de todas as tarefas. Tem de bater com a plataforma das imagens (scripts/publicar-imagens-nest.sh)."
  type        = string
  default     = "ARM64"
  validation {
    condition     = contains(["ARM64", "X86_64"], var.cpu_architecture)
    error_message = "cpu_architecture deve ser ARM64 ou X86_64."
  }
}

variable "api_port" {
  description = "Porta da API NestJS (contêiner e target group). Vem do módulo network, que abre o security group."
  type        = number
}

variable "vpc_id" { type = string }
variable "public_subnet_ids" { type = list(string) }
variable "private_subnet_ids" { type = list(string) }

variable "alb_sg_id" { type = string }
variable "api_sg_id" { type = string }
variable "worker_sg_id" { type = string }
variable "indexador_sg_id" { type = string }
variable "migrate_sg_id" { type = string }
variable "similaridade_sg_id" { type = string }
variable "processamento_sg_id" { type = string }
variable "meili_sg_id" { type = string }
variable "efs_sg_id" { type = string }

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
variable "db_app_user" { type = string }
variable "db_app_password_arn" { type = string }
variable "db_indexador_password_arn" { type = string }
variable "db_pool_max" {
  description = "Conexões por tarefa da API. Some os pools de todas as réplicas e compare com max_connections do RDS."
  type        = number
  default     = 5
}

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

variable "bedrock_modelo" {
  description = "Perfil de inferência do Bedrock usado pelo planejamento (BEDROCK_MODELO). A permissão da API cobre só este perfil e o modelo de base."
  type        = string
  default     = "us.amazon.nova-2-lite-v1:0"
}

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

variable "api_desired_count" {
  type    = number
  default = 2
  validation {
    condition     = var.api_desired_count >= 2
    error_message = "A API exige pelo menos duas tarefas."
  }
}

variable "api_stop_timeout" {
  description = "Segundos entre SIGTERM e SIGKILL na API (máximo do Fargate: 120)."
  type        = number
  default     = 60
}

variable "worker_cpu" {
  type    = number
  default = 512
}

variable "worker_memory" {
  type    = number
  default = 1024
}

variable "worker_desired_count" {
  type    = number
  default = 1
  validation {
    condition     = var.worker_desired_count >= 1
    error_message = "O worker exige pelo menos uma tarefa."
  }
}

variable "worker_stop_timeout" {
  description = "Segundos entre SIGTERM e SIGKILL no worker. O Fargate Spot avisa 2 minutos antes; 120 é o máximo do Fargate."
  type        = number
  default     = 120
}

variable "indexador_cpu" {
  type    = number
  default = 256
}

variable "indexador_memory" {
  type    = number
  default = 512
}

variable "indexador_intervalo_minutos" {
  description = "Intervalo entre execuções do indexador (--uma-vez), de 1 a 1440 minutos."
  type        = number
  default     = 5
  validation {
    condition     = var.indexador_intervalo_minutos >= 1 && var.indexador_intervalo_minutos <= 1440 && floor(var.indexador_intervalo_minutos) == var.indexador_intervalo_minutos
    error_message = "indexador_intervalo_minutos deve ser um inteiro entre 1 e 1440."
  }
}

variable "indexador_agendamento_ativo" {
  description = "Falso pausa o agendamento do indexador sem removê-lo."
  type        = bool
  default     = true
}

variable "meili_cpu" {
  type    = number
  default = 512
}

variable "meili_memory" {
  type    = number
  default = 1024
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
  description = "Tarefas do ranking. Com mais de uma, a primeira fica em FARGATE e as demais em FARGATE_SPOT."
  type        = number
  default     = 1
  validation {
    condition     = var.similaridade_desired_count >= 1
    error_message = "O ranking exige pelo menos uma tarefa."
  }
}

variable "processamento_cpu" {
  type    = number
  default = 1024
}

variable "processamento_memory" {
  type    = number
  default = 2048
}

variable "processamento_desired_count" {
  type    = number
  default = 1
  validation {
    condition     = var.processamento_desired_count >= 1
    error_message = "O processamento exige pelo menos uma tarefa."
  }
}

variable "processamento_stop_timeout" {
  description = "Tempo para terminar uma leitura em andamento antes do SIGKILL (máximo do Fargate: 120)."
  type        = number
  default     = 30
}

variable "service_discovery_namespace" {
  description = "Namespace DNS privado da Cloud Map (ex.: traco-hml.local), criado pela CLI"
  type        = string
}

variable "meili_registry_arn" {
  description = "ARN do serviço 'meili' na Cloud Map, criado pela CLI"
  type        = string
}

variable "similaridade_registry_arn" {
  description = "ARN do serviço 'similaridade' na Cloud Map, criado pela CLI (ver infra/RUNBOOK-NEST.md)"
  type        = string
}

variable "processamento_registry_arn" {
  description = "ARN do serviço 'processamento' na Cloud Map, criado pela CLI (ver infra/RUNBOOK-NEST.md)"
  type        = string
}

variable "dlq_arn" {
  description = "ARN da DLQ da fila de extração; a central administrativa lê quantas mensagens falharam."
  type        = string
  default     = ""
}

variable "admin_plataforma_uids" {
  description = "UIDs do Firebase que abrem a central administrativa (GET /admin/*). Vazio fecha a central."
  type        = list(string)
  default     = []
}

variable "custo_tag" {
  description = "Tag de alocação de custo que a central soma, chave=valor (ex.: \"projeto=traco\"). Vazio = filtro por serviço e região."
  type        = string
  default     = ""

  validation {
    condition     = can(regex("^([A-Za-z0-9_.:/+@-]+=[A-Za-z0-9_.:/+@ -]+)?$", var.custo_tag))
    error_message = "Use chave=valor, como projeto=traco."
  }
}

variable "custo_orcamento_mensal_usd" {
  description = "Orçamento mensal da AWS, em dólar, mostrado na central (ex.: \"50\"). Vazio = sem orçamento."
  type        = string
  default     = ""

  validation {
    condition     = can(regex("^(\\d{1,9}(\\.\\d{1,2})?)?$", var.custo_orcamento_mensal_usd))
    error_message = "Use um valor em dólar com até duas casas, como 50 ou 49.90."
  }
}
