locals {
  name = "${var.project}-${var.environment}"
}

module "network" {
  source = "../../modules/network"
  name   = local.name
  cidr   = var.vpc_cidr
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
