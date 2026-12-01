# Meilisearch: serviço próprio, dados no EFS, acessível só pela API e pelo indexador em
# meili.<name>.local:7700 (Cloud Map). Uma tarefa por vez: o LMDB não aceita dois processos
# no mesmo diretório, então o deploy para a antiga antes de subir a nova.
#
# As chaves restritas de busca (API) e de escrita (indexador) estão nos segredos
# meili-search-key e meili-index-key. A tarefa meili-init, que as criava, era do backend Python
# e não existe mais; as chaves e os índices persistem no EFS. O indexador cria o que faltar nos
# índices. O índice é derivado do Postgres: se o EFS for perdido, reconstrua com
# `--uma-vez --reindexar` (ver infra/RUNBOOK-NEST.md).

# ---------- Descoberta de serviço ----------
# Namespace e serviço da Cloud Map são criados pela CLI, fora do Terraform: o usuário de deploy
# não tem servicediscovery:ListTagsForResource, que o provider exige para gerenciá-los.
#   aws servicediscovery create-private-dns-namespace --name <name>.local --vpc <vpc>
#   aws servicediscovery create-service --name meili --namespace-id <ns> \
#     --dns-config 'RoutingPolicy=MULTIVALUE,DnsRecords=[{Type=A,TTL=10}]' \
#     --health-check-custom-config FailureThreshold=1

# ---------- EFS dos dados ----------
resource "aws_efs_file_system" "meili" {
  creation_token = "${var.name}-meili"
  encrypted      = true

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_efs_mount_target" "meili" {
  count           = 2 # o módulo network cria sempre 2 subnets privadas
  file_system_id  = aws_efs_file_system.meili.id
  subnet_id       = var.private_subnet_ids[count.index]
  security_groups = [var.efs_sg_id]
}

# A imagem oficial roda como root; o ponto de acesso fixa dono e permissões do diretório.
resource "aws_efs_access_point" "meili" {
  file_system_id = aws_efs_file_system.meili.id

  posix_user {
    uid = 0
    gid = 0
  }

  root_directory {
    path = "/meili_data"
    creation_info {
      owner_uid   = 0
      owner_gid   = 0
      permissions = "700"
    }
  }
}

# ---------- Meilisearch ----------
resource "aws_ecs_task_definition" "meili" {
  family                   = "${var.name}-meili"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.meili_cpu
  memory                   = var.meili_memory
  execution_role_arn       = aws_iam_role.execution["meili"].arn
  task_role_arn            = aws_iam_role.meili.arn
  skip_destroy             = true

  runtime_platform {
    cpu_architecture        = var.cpu_architecture
    operating_system_family = "LINUX"
  }

  volume {
    name = "dados"
    efs_volume_configuration {
      file_system_id     = aws_efs_file_system.meili.id
      transit_encryption = "ENABLED"
      authorization_config {
        access_point_id = aws_efs_access_point.meili.id
        iam             = "ENABLED"
      }
    }
  }

  container_definitions = jsonencode([{
    name         = "meilisearch"
    image        = var.meili_image
    essential    = true
    portMappings = [{ containerPort = 7700, protocol = "tcp" }]
    environment = [
      { name = "MEILI_ENV", value = "production" },
      { name = "MEILI_NO_ANALYTICS", value = "true" },
      { name = "MEILI_DB_PATH", value = "/meili_data/data.ms" },
      { name = "MEILI_DUMP_DIR", value = "/meili_data/dumps" },
      { name = "MEILI_SNAPSHOT_DIR", value = "/meili_data/snapshots" },
    ]
    secrets     = [{ name = "MEILI_MASTER_KEY", valueFrom = var.meili_master_key_arn }]
    mountPoints = [{ sourceVolume = "dados", containerPath = "/meili_data" }]
    healthCheck = {
      command     = ["CMD-SHELL", "curl -fsS http://127.0.0.1:7700/health || exit 1"]
      interval    = 15
      timeout     = 5
      retries     = 5
      startPeriod = 30
    }
    logConfiguration = {
      logDriver = "awslogs"
      options   = merge(local.log_options, { awslogs-stream-prefix = "meili" })
    }
  }])
}

resource "aws_ecs_service" "meili" {
  name            = "${var.name}-meili"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.meili.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  # Nunca duas tarefas no mesmo diretório do LMDB.
  deployment_minimum_healthy_percent = 0
  deployment_maximum_percent         = 100

  network_configuration {
    subnets          = var.public_subnet_ids
    security_groups  = [var.meili_sg_id]
    assign_public_ip = true # sem NAT: precisa de IP público para puxar a imagem do ECR
  }

  service_registries {
    registry_arn = var.meili_registry_arn
  }

  depends_on = [aws_efs_mount_target.meili]
}
