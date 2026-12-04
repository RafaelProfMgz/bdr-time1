locals {
  https             = var.certificate_arn != ""
  meili_url         = "http://meili.${var.service_discovery_namespace}:7700"
  similaridade_url  = "http://similaridade.${var.service_discovery_namespace}:8001"
  processamento_url = "http://processamento.${var.service_discovery_namespace}:8002"

  # Variáveis que a API e o worker leem (readConfig do NestJS). Nenhuma delas é segredo.
  environment_base = [
    { name = "APP_ENV", value = var.app_env },
    { name = "AWS_REGION", value = var.aws_region },
    { name = "DB_HOST", value = var.db_host },
    { name = "DB_PORT", value = tostring(var.db_port) },
    { name = "DB_NAME", value = var.db_name },
    { name = "PGSSLMODE", value = "no-verify" },
    { name = "DB_APP_USER", value = var.db_app_user },
    { name = "DB_POOL_MAX", value = tostring(var.db_pool_max) },
    { name = "S3_BUCKET", value = var.bucket_name },
    { name = "SQS_QUEUE_URL", value = var.queue_url },
    { name = "FIREBASE_PROJECT_ID", value = var.firebase_project_id },
    { name = "SIMILARIDADE_URL", value = local.similaridade_url },
    { name = "PROCESSAMENTO_URL", value = local.processamento_url },
  ]

  environment_api = concat(local.environment_base, [
    { name = "PORT", value = tostring(var.api_port) },
    { name = "CORS_ORIGINS", value = join(",", var.cors_origins) },
    { name = "MEILI_URL", value = local.meili_url },
    { name = "MEILI_INDEX", value = var.meili_index },
    { name = "BEDROCK_REGION", value = var.aws_region },
    { name = "BEDROCK_MODELO", value = var.bedrock_modelo },
    { name = "TRANSCRIBE_REGION", value = var.aws_region },
    # Central administrativa (GET /admin/*): UIDs do Firebase da equipe e orçamento mensal em dólar.
    { name = "ADMIN_PLATAFORMA_UIDS", value = join(",", var.admin_plataforma_uids) },
    { name = "CUSTO_ORCAMENTO_MENSAL_USD", value = var.custo_orcamento_mensal_usd },
    { name = "CUSTO_TAG", value = var.custo_tag },
  ])

  environment_worker = concat(local.environment_base, [
    { name = "WORKER_NEST_ATIVO", value = "true" },
  ])

  # Banco com o papel dono (só a migração). A API e o worker usam o papel de runtime e o indexador o
  # traco_indexador; os dois nomes vêm das migrações (0_base e 2_papel_indexador).
  environment_banco = [
    { name = "DB_HOST", value = var.db_host },
    { name = "DB_PORT", value = tostring(var.db_port) },
    { name = "DB_NAME", value = var.db_name },
    { name = "PGSSLMODE", value = "no-verify" },
  ]
  environment_dono      = concat(local.environment_banco, [{ name = "DB_USER", value = var.db_user }])
  environment_indexador = concat(local.environment_banco, [{ name = "DB_USER", value = "traco_indexador" }])

  # O segredo gerenciado pelo RDS é um JSON {"username","password"}; injeta só a senha.
  secret_db_dono = { name = "DB_PASSWORD", valueFrom = "${var.db_master_secret_arn}:password::" }
  secret_db_app  = { name = "DB_APP_PASSWORD", valueFrom = var.db_app_password_arn }

  # Cada processo recebe só o que usa.
  secrets_api = concat(
    [local.secret_db_app, { name = "MEILI_SEARCH_KEY", valueFrom = var.meili_search_key_arn }],
    var.firebase_credentials_arn == "" ? [] : [
      { name = "FIREBASE_CREDENTIALS_JSON", valueFrom = var.firebase_credentials_arn },
    ],
  )
  secrets_worker = [local.secret_db_app]
  secrets_indexador = [
    { name = "DB_PASSWORD", valueFrom = var.db_indexador_password_arn },
    { name = "MEILI_INDEX_KEY", valueFrom = var.meili_index_key_arn },
  ]
  secrets_migrate = [
    local.secret_db_dono, local.secret_db_app,
    { name = "DB_INDEXADOR_PASSWORD", valueFrom = var.db_indexador_password_arn },
  ]

  log_options = {
    awslogs-group  = aws_cloudwatch_log_group.this.name
    awslogs-region = var.aws_region
  }

  # Sem NAT: as tarefas ficam em subnet pública com IP público para puxar a imagem do ECR.
  # O security group de cada processo só aceita entrada do que precisa.
  subnets = var.public_subnet_ids
}

resource "aws_cloudwatch_log_group" "this" {
  name              = "/ecs/${var.name}"
  retention_in_days = 30
}

resource "aws_ecs_cluster" "this" {
  name = var.name
}

# FARGATE_SPOT para o que tolera interrupção (worker, similaridade, processamento, indexador).
# A API, o Meilisearch e a migração seguem com launch_type FARGATE.
resource "aws_ecs_cluster_capacity_providers" "this" {
  cluster_name       = aws_ecs_cluster.this.name
  capacity_providers = ["FARGATE", "FARGATE_SPOT"]

  default_capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 1
  }
}

# ---------- API NestJS ----------
# A porta (8000), o target group e o endereço público são os do backend anterior.
resource "aws_ecs_task_definition" "api" {
  family                   = "${var.name}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.api_cpu
  memory                   = var.api_memory
  execution_role_arn       = aws_iam_role.execution["api"].arn
  task_role_arn            = aws_iam_role.api.arn
  # O rollback de emergência (infra/RUNBOOK-NEST.md) aponta o serviço para a revisão anterior.
  skip_destroy = true

  runtime_platform {
    cpu_architecture        = var.cpu_architecture
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([{
    name         = "api"
    image        = var.api_image
    essential    = true
    stopTimeout  = var.api_stop_timeout
    portMappings = [{ containerPort = var.api_port, protocol = "tcp" }]
    environment  = local.environment_api
    secrets      = local.secrets_api
    # /health só diz que o processo vive (reinicia a tarefa travada). O ALB usa /health/ready.
    healthCheck = {
      command     = ["CMD", "node", "-e", "fetch('http://127.0.0.1:${var.api_port}/health').then(r=>{if(!r.ok)process.exitCode=1}).catch(()=>{process.exitCode=1})"]
      interval    = 15
      timeout     = 5
      retries     = 3
      startPeriod = 20
    }
    logConfiguration = {
      logDriver = "awslogs"
      options   = merge(local.log_options, { awslogs-stream-prefix = "api" })
    }
  }])
}

# ---------- Worker NestJS (consome a fila SQS) ----------
resource "aws_ecs_task_definition" "worker" {
  family                   = "${var.name}-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.worker_cpu
  memory                   = var.worker_memory
  execution_role_arn       = aws_iam_role.execution["worker"].arn
  task_role_arn            = aws_iam_role.worker.arn
  skip_destroy             = true

  runtime_platform {
    cpu_architecture        = var.cpu_architecture
    operating_system_family = "LINUX"
  }

  # Mesma imagem da API, outro ponto de entrada. Sem WORKER_NEST_ATIVO=true o processo sai.
  container_definitions = jsonencode([{
    name        = "worker"
    image       = var.api_image
    essential   = true
    stopTimeout = var.worker_stop_timeout
    command     = ["node", "dist/src/worker/main.js"]
    environment = local.environment_worker
    secrets     = local.secrets_worker
    logConfiguration = {
      logDriver = "awslogs"
      options   = merge(local.log_options, { awslogs-stream-prefix = "worker" })
    }
  }])
}

# ---------- Migração Prisma (tarefa única, disparada pelo usuário antes do deploy) ----------
# Nenhum serviço, agendamento ou apply executa esta tarefa. Ver infra/RUNBOOK-NEST.md.
resource "aws_ecs_task_definition" "migrate" {
  family                   = "${var.name}-migrate"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution["migrate"].arn
  skip_destroy             = true

  runtime_platform {
    cpu_architecture        = var.cpu_architecture
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([{
    name      = "migrate"
    image     = var.migrate_image
    essential = true
    environment = concat(local.environment_dono, [
      { name = "DB_APP_USER", value = var.db_app_user },
    ])
    secrets = local.secrets_migrate
    logConfiguration = {
      logDriver = "awslogs"
      options   = merge(local.log_options, { awslogs-stream-prefix = "migrate" })
    }
  }])
}

# ---------- ALB ----------
resource "aws_lb" "this" {
  name                       = var.name
  load_balancer_type         = "application"
  subnets                    = var.public_subnet_ids
  security_groups            = [var.alb_sg_id]
  drop_invalid_header_fields = true
  # A transcrição de áudio segue o tempo real (até 5 minutos) sem trafegar bytes na conexão do ALB.
  idle_timeout = 360
}

resource "aws_lb_target_group" "api" {
  name                 = "${var.name}-api"
  port                 = var.api_port
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = var.vpc_id
  deregistration_delay = 30

  # /health/ready tira do rodízio a tarefa que perdeu o banco. Com todas fora, o ALB volta a
  # enviar a todas.
  health_check {
    path                = "/health/ready"
    matcher             = "200"
    interval            = 15
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

resource "aws_lb_listener" "https" {
  count             = local.https ? 1 : 0
  load_balancer_arn = aws_lb.this.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.certificate_arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}

# Com certificado: redireciona para HTTPS. Sem certificado: encaminha (somente teste).
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.this.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = local.https ? "redirect" : "forward"
    target_group_arn = local.https ? null : aws_lb_target_group.api.arn

    dynamic "redirect" {
      for_each = local.https ? [1] : []
      content {
        port        = "443"
        protocol    = "HTTPS"
        status_code = "HTTP_301"
      }
    }
  }
}

# ---------- Serviços ----------
resource "aws_ecs_service" "api" {
  name                              = "${var.name}-api"
  cluster                           = aws_ecs_cluster.this.id
  task_definition                   = aws_ecs_task_definition.api.arn
  desired_count                     = var.api_desired_count
  launch_type                       = "FARGATE"
  health_check_grace_period_seconds = 60

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = local.subnets
    security_groups  = [var.api_sg_id]
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = var.api_port
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_lb_listener.http]
}

resource "aws_ecs_service" "worker" {
  name            = "${var.name}-worker"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.worker.arn
  desired_count   = var.worker_desired_count

  # Interrompido, o worker recebe SIGTERM, termina a mensagem atual e sai; a que não terminar
  # volta à fila quando o visibility timeout vence. Com mais de uma tarefa, a primeira fica em FARGATE.
  capacity_provider_strategy {
    capacity_provider = "FARGATE"
    base              = var.worker_desired_count > 1 ? 1 : 0
    weight            = 0
  }
  capacity_provider_strategy {
    capacity_provider = "FARGATE_SPOT"
    weight            = 1
  }
  # Exigido pelo provider para mudar capacity_provider_strategy em serviço existente.
  force_new_deployment = true

  network_configuration {
    subnets          = local.subnets
    security_groups  = [var.worker_sg_id]
    assign_public_ip = true
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_ecs_cluster_capacity_providers.this]
}
