locals {
  name       = "${var.project}-${var.environment}"
  public_url = var.public_domain != "" ? "https://${var.public_domain}" : "http://${module.ecs.alb_dns_name}"
}

module "network" {
  source = "../../modules/network"
  name   = local.name
  cidr   = var.vpc_cidr
}

module "ecr" {
  source = "../../modules/ecr"
  name   = "${local.name}-backend"
}

module "ecr_frontend" {
  source = "../../modules/ecr"
  name   = "${local.name}-frontend"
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
  cors_origins = distinct(concat(var.cors_origins, [local.public_url]))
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
  source               = "../../modules/ecs"
  name                 = local.name
  aws_region           = var.aws_region
  image                = "${module.ecr.repository_url}:${var.image_tag}"
  frontend_image       = var.frontend_image_tag == "" ? "" : "${module.ecr_frontend.repository_url}:${var.frontend_image_tag}"
  api_desired_count    = var.image_tag == "bootstrap" ? 0 : 1
  worker_desired_count = var.image_tag == "bootstrap" ? 0 : var.worker_desired_count

  vpc_id            = module.network.vpc_id
  public_subnet_ids = module.network.public_subnet_ids
  alb_sg_id         = module.network.alb_sg_id
  ecs_sg_id         = module.network.ecs_sg_id
  frontend_sg_id    = module.network.frontend_sg_id
  certificate_arn   = var.certificate_arn
  cors_origins      = var.cors_origins

  db_host              = module.rds.host
  db_port              = module.rds.port
  db_name              = module.rds.db_name
  db_user              = module.rds.db_user
  db_master_secret_arn = module.rds.master_secret_arn
  jwt_secret_arn       = module.secrets.jwt_secret_arn

  bucket_name = module.s3.bucket_name
  bucket_arn  = module.s3.bucket_arn
  queue_url   = module.sqs.queue_url
  queue_arn   = module.sqs.queue_arn
}
