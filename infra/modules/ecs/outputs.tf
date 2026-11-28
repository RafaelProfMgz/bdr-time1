output "cluster_name" { value = aws_ecs_cluster.this.name }
output "api_service_name" { value = aws_ecs_service.api.name }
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
