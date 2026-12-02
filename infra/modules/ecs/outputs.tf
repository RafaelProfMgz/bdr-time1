output "cluster_name" { value = aws_ecs_cluster.this.name }
output "api_service_name" { value = aws_ecs_service.api.name }
output "worker_service_name" { value = aws_ecs_service.worker.name }
output "similaridade_service_name" { value = aws_ecs_service.similaridade.name }
output "processamento_service_name" { value = aws_ecs_service.processamento.name }
output "meili_service_name" { value = aws_ecs_service.meili.name }
output "indexador_task_definition" { value = aws_ecs_task_definition.indexador.family }
output "indexador_schedule_name" { value = aws_scheduler_schedule.indexador.name }
output "migrate_task_definition" { value = aws_ecs_task_definition.migrate.family }
output "alb_dns_name" { value = aws_lb.this.dns_name }

# Rede das tarefas únicas (migrate e indexador `--reindexar`), no formato de `aws ecs run-task`.
output "migrate_network_config" {
  value = jsonencode({
    awsvpcConfiguration = {
      subnets        = local.subnets
      securityGroups = [var.migrate_sg_id]
      assignPublicIp = "ENABLED"
    }
  })
}

output "indexador_network_config" {
  value = jsonencode({
    awsvpcConfiguration = {
      subnets        = local.subnets
      securityGroups = [var.indexador_sg_id]
      assignPublicIp = "ENABLED"
    }
  })
}

output "api_target_group_arn" { value = aws_lb_target_group.api.arn }
