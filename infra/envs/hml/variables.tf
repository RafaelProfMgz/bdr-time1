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

# Tags das imagens no ECR: o SHA do commit que as gerou. Sem padrão, para nunca subir uma imagem
# por engano. A do worker é a da API.
variable "api_image_tag" {
  description = "SHA do commit da imagem da API NestJS e do worker (repositório traco-hml-api)."
  type        = string
  validation {
    condition     = can(regex("^[0-9a-f]{7,40}$", var.api_image_tag))
    error_message = "api_image_tag deve ser o SHA do commit (7 a 40 caracteres hexadecimais)."
  }
}

variable "indexador_image_tag" {
  description = "SHA do commit da imagem do indexador."
  type        = string
  validation {
    condition     = can(regex("^[0-9a-f]{7,40}$", var.indexador_image_tag))
    error_message = "indexador_image_tag deve ser o SHA do commit (7 a 40 caracteres hexadecimais)."
  }
}

variable "similaridade_image_tag" {
  description = "SHA do commit da imagem da similaridade."
  type        = string
  validation {
    condition     = can(regex("^[0-9a-f]{7,40}$", var.similaridade_image_tag))
    error_message = "similaridade_image_tag deve ser o SHA do commit (7 a 40 caracteres hexadecimais)."
  }
}

variable "processamento_image_tag" {
  description = "SHA do commit da imagem do processamento."
  type        = string
  validation {
    condition     = can(regex("^[0-9a-f]{7,40}$", var.processamento_image_tag))
    error_message = "processamento_image_tag deve ser o SHA do commit (7 a 40 caracteres hexadecimais)."
  }
}

variable "migrate_image_tag" {
  description = "SHA do commit da imagem das migrações Prisma."
  type        = string
  validation {
    condition     = can(regex("^[0-9a-f]{7,40}$", var.migrate_image_tag))
    error_message = "migrate_image_tag deve ser o SHA do commit (7 a 40 caracteres hexadecimais)."
  }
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

variable "ecs_ativo" {
  description = <<-EOT
    Liga o caminho ECS: RDS, ALB, cluster, serviços e roles IAM. Desligado, nada disso existe e o
    backend roda na EC2 (scripts/deploy-ec2.sh). Ligar exige quem possa criar roles IAM; ao
    desligar, o RDS sai com snapshot final (traco-hml-final). Rede, S3, SQS, ECR e segredos ficam.
  EOT
  type        = bool
  default     = false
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

variable "similaridade_registry_arn" {
  description = "ARN do serviço 'similaridade' na Cloud Map, criado pela CLI (ver infra/RUNBOOK-NEST.md)."
  type        = string
}

variable "processamento_registry_arn" {
  description = "ARN do serviço 'processamento' na Cloud Map, criado pela CLI (ver infra/RUNBOOK-NEST.md)."
  type        = string
}

variable "api_desired_count" {
  type    = number
  default = 2
}

variable "worker_desired_count" {
  type    = number
  default = 1
}

variable "similaridade_desired_count" {
  type    = number
  default = 1
}

variable "processamento_desired_count" {
  type    = number
  default = 1
}

variable "db_pool_max" {
  description = "Conexões por tarefa da API. Some os pools de todas as réplicas e compare com max_connections do RDS."
  type        = number
  default     = 5
}

variable "indexador_intervalo_minutos" {
  description = "Intervalo entre execuções do indexador (--uma-vez), de 1 a 1440 minutos."
  type        = number
  default     = 5
}

variable "indexador_agendamento_ativo" {
  description = "Falso pausa o agendamento do indexador sem removê-lo."
  type        = bool
  default     = true
}

variable "bedrock_modelo" {
  description = "Perfil de inferência do Bedrock usado pelo planejamento."
  type        = string
  default     = "us.amazon.nova-2-lite-v1:0"
}

# ---------- Central administrativa (infra/README-ADMIN.md) ----------
variable "admin_plataforma_uids" {
  description = "UIDs do Firebase da equipe que abrem a central administrativa. Fica no tfvars (fora do Git)."
  type        = list(string)
  default     = []
}

variable "custo_tag" {
  description = "Tag de alocação de custo, chave=valor (ex.: \"projeto=traco\"). Só preencha depois que a tag estiver ativa no Billing: filtra a central e o alerta do Budgets."
  type        = string
  default     = ""
}

variable "custo_orcamento_mensal_usd" {
  description = "Orçamento mensal da AWS em dólar (ex.: \"50\"): exibido na central e usado pelo alerta do Budgets."
  type        = string
  default     = ""
}

variable "orcamento_alerta_emails" {
  description = "E-mails que recebem o alerta do AWS Budgets. Vazio (padrão) não cria o orçamento."
  type        = list(string)
  default     = []
}
