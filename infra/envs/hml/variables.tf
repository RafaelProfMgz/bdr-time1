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

variable "nest_habilitado" {
  description = "Cria os repositórios ECR e os serviços ECS da API NestJS e do ranking. Desligado, nada disso existe."
  type        = bool
  default     = false
}

variable "nest_image_tag" {
  description = "SHA curto do commit da imagem da API NestJS no ECR (publicada por scripts/publicar-imagens-nest.sh)."
  type        = string
  default     = ""
  validation {
    condition     = !var.nest_habilitado || can(regex("^[0-9a-f]{7,40}$", var.nest_image_tag))
    error_message = "Com nest_habilitado = true, nest_image_tag deve ser o SHA do commit (7 a 40 caracteres hexadecimais)."
  }
}

variable "similaridade_image_tag" {
  description = "SHA curto do commit da imagem do ranking no ECR."
  type        = string
  default     = ""
  validation {
    condition     = !var.nest_habilitado || can(regex("^[0-9a-f]{7,40}$", var.similaridade_image_tag))
    error_message = "Com nest_habilitado = true, similaridade_image_tag deve ser o SHA do commit (7 a 40 caracteres hexadecimais)."
  }
}

variable "similaridade_registry_arn" {
  description = "ARN do serviço 'similaridade' na Cloud Map, criado pela CLI (ver infra/RUNBOOK-NEST.md)."
  type        = string
  default     = ""
  validation {
    condition     = !var.nest_habilitado || var.similaridade_registry_arn != ""
    error_message = "Com nest_habilitado = true, similaridade_registry_arn é obrigatório."
  }
}

variable "nest_listener_habilitado" {
  description = "Autoriza a regra do ALB que divide o tráfego entre o legado e o NestJS. Exige nest_habilitado e nest_peso_trafego > 0. Ligar o peso é a troca de tráfego e é decisão do usuário."
  type        = bool
  default     = false
  validation {
    condition     = !var.nest_listener_habilitado || var.nest_habilitado
    error_message = "nest_listener_habilitado exige nest_habilitado = true."
  }
}

variable "nest_peso_trafego" {
  description = "Percentual do tráfego (0 a 100) enviado ao NestJS. Maior que 0 exige nest_listener_habilitado = true. Ligar o peso é a troca de tráfego e é decisão do usuário."
  type        = number
  default     = 0
  validation {
    condition     = var.nest_peso_trafego == 0 || var.nest_listener_habilitado
    error_message = "nest_peso_trafego > 0 exige nest_listener_habilitado = true."
  }
  validation {
    condition     = var.nest_peso_trafego >= 0 && var.nest_peso_trafego <= 100 && floor(var.nest_peso_trafego) == var.nest_peso_trafego
    error_message = "nest_peso_trafego deve ser um inteiro entre 0 e 100."
  }
}

variable "nest_cidrs_teste" {
  description = "CIDRs autorizados a chamar o NestJS pelo cabeçalho X-Traco-Backend: nest. Vazio (padrão): nenhuma regra de teste existe e o NestJS não recebe tráfego público."
  type        = list(string)
  default     = []
  validation {
    condition     = alltrue([for c in var.nest_cidrs_teste : can(cidrhost(c, 0)) && tonumber(split("/", c)[1]) >= 8])
    error_message = "nest_cidrs_teste aceita apenas CIDRs IPv4 válidos com prefixo /8 ou mais específico (nunca 0.0.0.0/0)."
  }
  validation {
    condition     = length(var.nest_cidrs_teste) == 0 || var.nest_habilitado
    error_message = "nest_cidrs_teste preenchida exige nest_habilitado = true."
  }
  validation {
    condition     = length(var.nest_cidrs_teste) <= 4
    error_message = "nest_cidrs_teste aceita no máximo 4 CIDRs (o ALB limita a 5 condições por regra, uma é o cabeçalho)."
  }
}

variable "nest_desired_count" {
  type    = number
  default = 2
}

variable "similaridade_desired_count" {
  type    = number
  default = 2
}

variable "nest_db_pool_max" {
  description = "Conexões por tarefa da API NestJS. Some os pools de todas as réplicas e compare com max_connections do RDS."
  type        = number
  default     = 5
}
