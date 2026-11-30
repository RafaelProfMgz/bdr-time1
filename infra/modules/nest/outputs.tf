output "nest_service_name" { value = aws_ecs_service.nest.name }
output "similaridade_service_name" { value = aws_ecs_service.similaridade.name }
output "nest_target_group_arn" { value = aws_lb_target_group.nest.arn }
output "similaridade_url" { value = local.similaridade_url }
