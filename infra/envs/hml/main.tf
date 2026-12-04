locals {
  name = "${var.project}-${var.environment}"

  # Um repositório por imagem. O worker usa a imagem da API.
  repositorios = toset(["api", "indexador", "similaridade", "processamento", "migrate"])
}

module "network" {
  source = "../../modules/network"
  name   = local.name
  cidr   = var.vpc_cidr
}

# Tags imutáveis: cada versão é o SHA do commit. O usuário de deploy não tem
# ecr:PutLifecyclePolicy; limpar imagens antigas à mão.
module "repos" {
  for_each         = local.repositorios
  source           = "../../modules/ecr"
  name             = "${local.name}-${each.key}"
  lifecycle_policy = false
}

# Espelho da imagem oficial do Meilisearch (evita o limite de pulls anônimos do Docker Hub).
module "ecr_meili" {
  source           = "../../modules/ecr"
  name             = "${local.name}-meilisearch"
  lifecycle_policy = false
}

# RDS e ECS só existem com ecs_ativo = true (variables.tf).
module "rds" {
  count               = var.ecs_ativo ? 1 : 0
  source              = "../../modules/rds"
  name                = local.name
  subnet_ids          = module.network.private_subnet_ids
  security_group_id   = module.network.rds_sg_id
  instance_class      = var.db_instance_class
  db_name             = "traco"
  db_user             = "traco_admin"
  deletion_protection = var.db_deletion_protection
}

module "s3" {
  source       = "../../modules/s3"
  bucket_name  = var.documents_bucket_name
  cors_origins = var.cors_origins
}

module "sqs" {
  source = "../../modules/sqs"
  name   = "${local.name}-extracao"
}

# Senhas e chaves só do caminho ECS: o deploy na EC2 usa o segredo traco-hml/ec2-env.
module "secrets" {
  count  = var.ecs_ativo ? 1 : 0
  source = "../../modules/secrets"
  name   = local.name
}

module "ecs" {
  count      = var.ecs_ativo ? 1 : 0
  source     = "../../modules/ecs"
  name       = local.name
  aws_region = var.aws_region
  app_env    = var.environment

  api_image           = "${module.repos["api"].repository_url}:${var.api_image_tag}"
  indexador_image     = "${module.repos["indexador"].repository_url}:${var.indexador_image_tag}"
  similaridade_image  = "${module.repos["similaridade"].repository_url}:${var.similaridade_image_tag}"
  processamento_image = "${module.repos["processamento"].repository_url}:${var.processamento_image_tag}"
  migrate_image       = "${module.repos["migrate"].repository_url}:${var.migrate_image_tag}"

  vpc_id              = module.network.vpc_id
  api_port            = module.network.api_port
  public_subnet_ids   = module.network.public_subnet_ids
  private_subnet_ids  = module.network.private_subnet_ids
  alb_sg_id           = module.network.alb_sg_id
  api_sg_id           = module.network.api_sg_id
  worker_sg_id        = module.network.worker_sg_id
  indexador_sg_id     = module.network.indexador_sg_id
  migrate_sg_id       = module.network.migrate_sg_id
  similaridade_sg_id  = module.network.similaridade_sg_id
  processamento_sg_id = module.network.processamento_sg_id
  meili_sg_id         = module.network.meili_sg_id
  efs_sg_id           = module.network.efs_sg_id
  certificate_arn     = var.certificate_arn
  cors_origins        = var.cors_origins

  db_host                   = module.rds[0].host
  db_port                   = module.rds[0].port
  db_name                   = module.rds[0].db_name
  db_user                   = module.rds[0].db_user
  db_master_secret_arn      = module.rds[0].master_secret_arn
  db_app_user               = "traco_app"
  db_app_password_arn       = module.secrets[0].db_app_password_arn
  db_indexador_password_arn = module.secrets[0].db_indexador_password_arn
  db_pool_max               = var.db_pool_max

  service_discovery_namespace = var.service_discovery_namespace
  meili_registry_arn          = var.meili_registry_arn
  similaridade_registry_arn   = var.similaridade_registry_arn
  processamento_registry_arn  = var.processamento_registry_arn
  meili_image                 = "${module.ecr_meili.repository_url}:${var.meili_version}"
  meili_master_key_arn        = module.secrets[0].meili_master_key_arn
  meili_search_key_arn        = module.secrets[0].meili_search_key_arn
  meili_index_key_arn         = module.secrets[0].meili_index_key_arn

  firebase_project_id      = var.firebase_project_id
  firebase_credentials_arn = var.firebase_credentials_secret_arn
  bedrock_modelo           = var.bedrock_modelo

  bucket_name = module.s3.bucket_name
  bucket_arn  = module.s3.bucket_arn
  queue_url   = module.sqs.queue_url
  queue_arn   = module.sqs.queue_arn
  dlq_arn     = module.sqs.dlq_arn

  admin_plataforma_uids      = var.admin_plataforma_uids
  custo_orcamento_mensal_usd = var.custo_orcamento_mensal_usd
  custo_tag                  = var.custo_tag

  api_desired_count           = var.api_desired_count
  worker_desired_count        = var.worker_desired_count
  similaridade_desired_count  = var.similaridade_desired_count
  processamento_desired_count = var.processamento_desired_count
  indexador_intervalo_minutos = var.indexador_intervalo_minutos
  indexador_agendamento_ativo = var.indexador_agendamento_ativo
}

# RDS e ECS passaram a ter count (ecs_ativo): o state antigo endereça sem índice.
moved {
  from = module.rds
  to   = module.rds[0]
}

moved {
  from = module.ecs
  to   = module.ecs[0]
}

moved {
  from = module.secrets
  to   = module.secrets[0]
}

# ---------- Migração de estado do corte ----------
# O backend Python deixa de existir e o NestJS ocupa o mesmo serviço ECS, o mesmo target group e o
# mesmo ALB (aws_ecs_service.api, aws_lb_target_group.api): esses recursos mudam no lugar.
#
# O ranking (similaridade) já existia no módulo `nest` e passa para os módulos `ecs` e `network`
# com os mesmos nomes na AWS. Sem estes blocos o plano o destruiria e recriaria.
moved {
  from = module.nest[0].aws_cloudwatch_log_group.similaridade
  to   = module.ecs[0].aws_cloudwatch_log_group.similaridade
}

moved {
  from = module.nest[0].aws_ecs_task_definition.similaridade
  to   = module.ecs[0].aws_ecs_task_definition.similaridade
}

moved {
  from = module.nest[0].aws_ecs_service.similaridade
  to   = module.ecs[0].aws_ecs_service.similaridade
}

moved {
  from = module.nest[0].aws_security_group.similaridade
  to   = module.network.aws_security_group.similaridade
}

moved {
  from = module.nest[0].aws_iam_role.similaridade_execution
  to   = module.ecs[0].aws_iam_role.execution["similaridade"]
}

moved {
  from = module.nest[0].aws_iam_role_policy_attachment.similaridade_execution_managed
  to   = module.ecs[0].aws_iam_role_policy_attachment.execution_managed["similaridade"]
}

moved {
  from = module.ecr_similaridade[0]
  to   = module.repos["similaridade"]
}

# Os repositórios `traco-hml-backend` (imagem Python) e `traco-hml-nest` (imagem da convivência)
# saem do Terraform sem serem destruídos: o ECR recusa apagar repositório com imagem e as imagens
# antigas servem de histórico. Apague-os à mão quando não precisar mais delas.
removed {
  from = module.ecr

  lifecycle {
    destroy = false
  }
}

removed {
  from = module.ecr_nest

  lifecycle {
    destroy = false
  }
}
