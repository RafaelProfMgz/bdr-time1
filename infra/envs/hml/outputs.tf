output "cluster_name" { value = module.ecs.cluster_name }
output "alb_dns_name" { value = module.ecs.alb_dns_name }
output "api_service_name" { value = module.ecs.api_service_name }
output "worker_service_name" { value = module.ecs.worker_service_name }
output "similaridade_service_name" { value = module.ecs.similaridade_service_name }
output "processamento_service_name" { value = module.ecs.processamento_service_name }
output "meili_service_name" { value = module.ecs.meili_service_name }
output "indexador_task_definition" { value = module.ecs.indexador_task_definition }
output "indexador_schedule_name" { value = module.ecs.indexador_schedule_name }
output "indexador_network_config" { value = module.ecs.indexador_network_config }
output "migrate_task_definition" { value = module.ecs.migrate_task_definition }
output "migrate_network_config" { value = module.ecs.migrate_network_config }
output "ecr_repositorios" {
  description = "URL de cada repositório ECR, por nome (api, indexador, similaridade, processamento, migrate)."
  value       = { for k, m in module.repos : k => m.repository_url }
}
output "ecr_meili_url" { value = module.ecr_meili.repository_url }
output "meili_version" { value = var.meili_version }
output "documents_bucket" { value = module.s3.bucket_name }
output "queue_url" { value = module.sqs.queue_url }
