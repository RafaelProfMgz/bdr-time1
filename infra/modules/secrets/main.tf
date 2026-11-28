# Segredos da aplicação. O valor do JWT é gerado aqui e fica no state (bucket criptografado
# e privado). A senha do banco é gerenciada pelo RDS e não passa por este módulo.

variable "name" { type = string }

resource "random_password" "jwt" {
  length  = 64
  special = false
}

resource "aws_secretsmanager_secret" "jwt" {
  name                    = "${var.name}/jwt-secret"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "jwt" {
  secret_id     = aws_secretsmanager_secret.jwt.id
  secret_string = random_password.jwt.result
}

output "jwt_secret_arn" {
  value      = aws_secretsmanager_secret.jwt.arn
  depends_on = [aws_secretsmanager_secret_version.jwt]
}
