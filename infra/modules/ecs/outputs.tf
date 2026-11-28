output "cluster_name" { value = aws_ecs_cluster.this.name }
output "api_service_name" { value = aws_ecs_service.api.name }
output "frontend_service_name" { value = one(aws_ecs_service.frontend[*].name) }
output "api_task_definition" { value = aws_ecs_task_definition.api.arn }
output "frontend_task_definition" { value = one(aws_ecs_task_definition.frontend[*].arn) }
output "worker_task_definition" { value = aws_ecs_task_definition.worker.arn }
output "worker_service_name" { value = aws_ecs_service.worker.name }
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
