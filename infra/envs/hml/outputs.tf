output "ecr_url" { value = module.ecr.repository_url }
output "frontend_ecr_url" { value = module.ecr_frontend.repository_url }
output "alb_dns_name" { value = module.ecs.alb_dns_name }
output "public_url" { value = local.public_url }
output "cluster_name" { value = module.ecs.cluster_name }
output "api_service_name" { value = module.ecs.api_service_name }
output "frontend_service_name" { value = module.ecs.frontend_service_name }
output "frontend_image_tag" { value = module.ecs.frontend_task_definition == null ? "" : var.frontend_image_tag }
output "worker_service_name" { value = module.ecs.worker_service_name }
output "api_task_definition" { value = module.ecs.api_task_definition }
output "frontend_task_definition" { value = module.ecs.frontend_task_definition }
output "worker_task_definition" { value = module.ecs.worker_task_definition }
output "migrate_task_definition" { value = module.ecs.migrate_task_definition }
output "migrate_network_config" { value = module.ecs.migrate_network_config }
output "documents_bucket" { value = module.s3.bucket_name }
output "queue_url" { value = module.sqs.queue_url }
