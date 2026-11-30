locals {
  name = "${var.project}-${var.environment}"
}

module "network" {
  source = "../../modules/network"
  name   = local.name
  cidr   = var.vpc_cidr

  # Só a API NestJS ganha acesso ao RDS e ao Meilisearch; o ranking não acessa nenhum dos dois.
  nest_habilitado = var.nest_habilitado
  nest_sg_id      = var.nest_habilitado ? module.nest[0].nest_sg_id : ""
}

module "ecr" {
  source = "../../modules/ecr"
  name   = "${local.name}-backend"
  # O usuário de deploy não tem ecr:PutLifecyclePolicy; limpar imagens antigas à mão.
  lifecycle_policy = false
}

# Espelho da imagem oficial do Meilisearch (evita o limite de pulls anônimos do Docker Hub).
module "ecr_meili" {
  source           = "../../modules/ecr"
  name             = "${local.name}-meilisearch"
  lifecycle_policy = false
}

module "rds" {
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

module "secrets" {
  source = "../../modules/secrets"
  name   = local.name
}

module "ecs" {
  source     = "../../modules/ecs"
  name       = local.name
  aws_region = var.aws_region
  image      = "${module.ecr.repository_url}:${var.image_tag}"

  vpc_id             = module.network.vpc_id
  public_subnet_ids  = module.network.public_subnet_ids
  private_subnet_ids = module.network.private_subnet_ids
  alb_sg_id          = module.network.alb_sg_id
  ecs_sg_id          = module.network.ecs_sg_id
  meili_sg_id        = module.network.meili_sg_id
  efs_sg_id          = module.network.efs_sg_id
  certificate_arn    = var.certificate_arn
  cors_origins       = var.cors_origins

  db_host              = module.rds.host
  db_port              = module.rds.port
  db_name              = module.rds.db_name
  db_user              = module.rds.db_user
  db_master_secret_arn = module.rds.master_secret_arn
  jwt_secret_arn       = module.secrets.jwt_secret_arn
  db_app_user          = "traco_app"
  db_app_password_arn  = module.secrets.db_app_password_arn

  service_discovery_namespace = var.service_discovery_namespace
  meili_registry_arn          = var.meili_registry_arn
  meili_image                 = "${module.ecr_meili.repository_url}:${var.meili_version}"
  meili_master_key_arn        = module.secrets.meili_master_key_arn
  meili_search_key_arn        = module.secrets.meili_search_key_arn
  meili_index_key_arn         = module.secrets.meili_index_key_arn

  firebase_project_id      = var.firebase_project_id
  firebase_credentials_arn = var.firebase_credentials_secret_arn

  bucket_name = module.s3.bucket_name
  bucket_arn  = module.s3.bucket_arn
  queue_url   = module.sqs.queue_url
  queue_arn   = module.sqs.queue_arn
}

# ---------- API NestJS e ranking (desligados por padrão) ----------
# Com nest_habilitado = false nada abaixo é criado e o ambiente atual não muda.
module "ecr_nest" {
  count            = var.nest_habilitado ? 1 : 0
  source           = "../../modules/ecr"
  name             = "${local.name}-nest"
  lifecycle_policy = false
}

module "ecr_similaridade" {
  count            = var.nest_habilitado ? 1 : 0
  source           = "../../modules/ecr"
  name             = "${local.name}-similaridade"
  lifecycle_policy = false
}

module "nest" {
  count  = var.nest_habilitado ? 1 : 0
  source = "../../modules/nest"

  name       = local.name
  app_env    = var.environment
  aws_region = var.aws_region

  cluster_name            = module.ecs.cluster_name
  vpc_id                  = module.network.vpc_id
  public_subnet_ids       = module.network.public_subnet_ids
  alb_sg_id               = module.network.alb_sg_id
  rds_sg_id               = module.network.rds_sg_id
  meili_sg_id             = module.network.meili_sg_id
  listener_arn            = module.ecs.api_listener_arn
  legacy_target_group_arn = module.ecs.api_target_group_arn
  listener_habilitado     = var.nest_listener_habilitado
  peso_trafego            = var.nest_peso_trafego
  cidrs_teste             = var.nest_cidrs_teste

  cors_origins        = var.cors_origins
  db_host             = module.rds.host
  db_port             = module.rds.port
  db_name             = module.rds.db_name
  db_user             = module.rds.db_user
  db_app_user         = "traco_app"
  db_app_password_arn = module.secrets.db_app_password_arn
  db_pool_max         = var.nest_db_pool_max

  meili_url            = "http://meili.${var.service_discovery_namespace}:7700"
  meili_index          = "traco_itens"
  meili_search_key_arn = module.secrets.meili_search_key_arn

  firebase_project_id      = var.firebase_project_id
  firebase_credentials_arn = var.firebase_credentials_secret_arn

  bucket_name = module.s3.bucket_name
  bucket_arn  = module.s3.bucket_arn
  queue_url   = module.sqs.queue_url
  queue_arn   = module.sqs.queue_arn

  service_discovery_namespace = var.service_discovery_namespace
  similaridade_registry_arn   = var.similaridade_registry_arn

  nest_image                 = "${module.ecr_nest[0].repository_url}:${var.nest_image_tag}"
  similaridade_image         = "${module.ecr_similaridade[0].repository_url}:${var.similaridade_image_tag}"
  nest_desired_count         = var.nest_desired_count
  similaridade_desired_count = var.similaridade_desired_count
}

# Impede a combinação incoerente: autorizar a regra por peso sem definir o peso. A outra direção
# (peso > 0 sem listener) é validada em nest_peso_trafego.
resource "terraform_data" "nest_troca_de_trafego" {
  lifecycle {
    precondition {
      condition     = !var.nest_listener_habilitado || var.nest_peso_trafego > 0
      error_message = "nest_listener_habilitado = true exige nest_peso_trafego > 0. Sem peso a regra não existe."
    }
  }
}
