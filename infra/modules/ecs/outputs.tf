output "cluster_name" { value = aws_ecs_cluster.this.name }
output "api_service_name" { value = aws_ecs_service.api.name }
output "worker_service_name" { value = aws_ecs_service.worker.name }
output "indexador_service_name" { value = aws_ecs_service.indexador.name }
output "meili_service_name" { value = aws_ecs_service.meili.name }
output "meili_init_task_definition" { value = aws_ecs_task_definition.meili_init.arn }
output "migrate_task_definition" { value = aws_ecs_task_definition.migrate.arn }
output "alb_dns_name" { value = aws_lb.this.dns_name }

# Pronto para: aws ecs run-task --network-configuration "$(terraform output -raw ...)"
output "migrate_network_config" {
  value = jsonencode({
    awsvpcConfiguration = {
      subnets        = local.network.subnets
      securityGroups = local.network.security_groups
      assignPublicIp = "ENABLED"
    }
  })
}

output "api_target_group_arn" { value = aws_lb_target_group.api.arn }

# Listener que atende a API: HTTPS quando há certificado; o HTTP só redireciona.
output "api_listener_arn" {
  value = local.https ? aws_lb_listener.https[0].arn : aws_lb_listener.http.arn
}
