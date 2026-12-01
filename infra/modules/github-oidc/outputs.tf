output "role_arn" {
  description = "Valor da variável AWS_DEPLOY_ROLE_ARN do environment no GitHub."
  value       = aws_iam_role.deploy.arn
}
