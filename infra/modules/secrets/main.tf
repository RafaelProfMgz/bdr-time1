# Segredos da aplicação. Valores gerados aqui (JWT, senhas dos usuários do app e do indexador,
# chave mestra do Meilisearch) ficam no state (bucket criptografado e privado). A senha do dono do banco é
# gerenciada pelo RDS e não passa por este módulo.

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

# ---------- Usuário do app no Postgres (sujeito ao RLS, criado pela migração) ----------
resource "random_password" "db_app" {
  length  = 40
  special = false
}

resource "aws_secretsmanager_secret" "db_app" {
  name                    = "${var.name}/db-app-password"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "db_app" {
  secret_id     = aws_secretsmanager_secret.db_app.id
  secret_string = random_password.db_app.result
}

# ---------- Usuário do indexador no Postgres (traco_indexador, criado pela migração) ----------
resource "random_password" "db_indexador" {
  length  = 40
  special = false
}

resource "aws_secretsmanager_secret" "db_indexador" {
  name                    = "${var.name}/db-indexador-password"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "db_indexador" {
  secret_id     = aws_secretsmanager_secret.db_indexador.id
  secret_string = random_password.db_indexador.result
}

# ---------- Meilisearch ----------
# A chave mestra fica só com o Meilisearch e com a tarefa meili-init. A API e o indexador
# recebem chaves restritas, criadas pela meili-init e gravadas nos dois segredos abaixo.
resource "random_password" "meili_master" {
  length  = 48
  special = false
}

resource "aws_secretsmanager_secret" "meili_master" {
  name                    = "${var.name}/meili-master-key"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "meili_master" {
  secret_id     = aws_secretsmanager_secret.meili_master.id
  secret_string = random_password.meili_master.result
}

resource "aws_secretsmanager_secret" "meili_keys" {
  for_each                = toset(["search", "index"])
  name                    = "${var.name}/meili-${each.key}-key"
  recovery_window_in_days = 7
}

# Valor provisório só para o ECS conseguir iniciar as tarefas; a meili-init grava o real.
resource "aws_secretsmanager_secret_version" "meili_keys" {
  for_each      = toset(["search", "index"])
  secret_id     = aws_secretsmanager_secret.meili_keys[each.key].id
  secret_string = "pendente-meili-init"

  lifecycle {
    ignore_changes = [secret_string, version_stages]
  }
}

output "jwt_secret_arn" { value = aws_secretsmanager_secret.jwt.arn }
output "db_app_password_arn" { value = aws_secretsmanager_secret.db_app.arn }
output "db_indexador_password_arn" { value = aws_secretsmanager_secret.db_indexador.arn }
output "meili_master_key_arn" { value = aws_secretsmanager_secret.meili_master.arn }
output "meili_search_key_arn" { value = aws_secretsmanager_secret.meili_keys["search"].arn }
output "meili_index_key_arn" { value = aws_secretsmanager_secret.meili_keys["index"].arn }
