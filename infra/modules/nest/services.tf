locals {
  similaridade_url = "http://similaridade.${var.service_discovery_namespace}:8001"

  nest_environment = [
    { name = "APP_ENV", value = var.app_env },
    { name = "PORT", value = "8001" },
    { name = "CORS_ORIGINS", value = join(",", var.cors_origins) },
    { name = "DB_HOST", value = var.db_host },
    { name = "DB_PORT", value = tostring(var.db_port) },
    { name = "DB_NAME", value = var.db_name },
    { name = "DB_USER", value = var.db_user },
    { name = "DB_APP_USER", value = var.db_app_user },
    { name = "DB_POOL_MAX", value = tostring(var.db_pool_max) },
    { name = "AWS_REGION", value = var.aws_region },
    { name = "S3_BUCKET", value = var.bucket_name },
    { name = "SQS_QUEUE_URL", value = var.queue_url },
    { name = "MEILI_URL", value = var.meili_url },
    { name = "MEILI_INDEX", value = var.meili_index },
    { name = "FIREBASE_PROJECT_ID", value = var.firebase_project_id },
    { name = "SIMILARIDADE_URL", value = local.similaridade_url },
  ]

  nest_secrets = concat(
    [
      { name = "DB_APP_PASSWORD", valueFrom = var.db_app_password_arn },
      { name = "MEILI_SEARCH_KEY", valueFrom = var.meili_search_key_arn },
    ],
    var.firebase_credentials_arn == "" ? [] : [
      { name = "FIREBASE_CREDENTIALS_JSON", valueFrom = var.firebase_credentials_arn },
    ],
  )
}

resource "aws_cloudwatch_log_group" "nest" {
  name              = "/ecs/${var.name}-nest"
  retention_in_days = var.log_retention_days
}

resource "aws_cloudwatch_log_group" "similaridade" {
  name              = "/ecs/${var.name}-similaridade"
  retention_in_days = var.log_retention_days
}

# ---------- API NestJS ----------
resource "aws_ecs_task_definition" "nest" {
  family                   = "${var.name}-nest"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.nest_cpu
  memory                   = var.nest_memory
  execution_role_arn       = aws_iam_role.nest_execution.arn
  task_role_arn            = aws_iam_role.nest_task.arn

  container_definitions = jsonencode([{
    name         = "nest"
    image        = var.nest_image
    essential    = true
    stopTimeout  = var.nest_stop_timeout
    portMappings = [{ containerPort = 8001, protocol = "tcp" }]
    environment  = local.nest_environment
    secrets      = local.nest_secrets
    healthCheck = {
      command     = ["CMD", "node", "-e", "fetch('http://127.0.0.1:8001/health').then(r=>{if(!r.ok)process.exitCode=1}).catch(()=>{process.exitCode=1})"]
      interval    = 15
      timeout     = 5
      retries     = 3
      startPeriod = 20
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.nest.name
        awslogs-region        = var.aws_region
        awslogs-stream-prefix = "nest"
      }
    }
  }])
}

resource "aws_ecs_service" "nest" {
  name                              = "${var.name}-nest"
  cluster                           = var.cluster_name
  task_definition                   = aws_ecs_task_definition.nest.arn
  desired_count                     = var.nest_desired_count
  launch_type                       = "FARGATE"
  health_check_grace_period_seconds = 60

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = var.public_subnet_ids
    security_groups  = [aws_security_group.nest.id, var.legacy_ecs_sg_id]
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.nest.arn
    container_name   = "nest"
    container_port   = 8001
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_lb_listener_rule.teste]
}

# ---------- Ranking (similaridade): endpoint interno, sem ALB ----------
resource "aws_ecs_task_definition" "similaridade" {
  family                   = "${var.name}-similaridade"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.similaridade_cpu
  memory                   = var.similaridade_memory
  execution_role_arn       = aws_iam_role.similaridade_execution.arn

  container_definitions = jsonencode([{
    name         = "similaridade"
    image        = var.similaridade_image
    essential    = true
    stopTimeout  = var.similaridade_stop_timeout
    portMappings = [{ containerPort = 8001, protocol = "tcp" }]
    healthCheck = {
      command     = ["CMD", "python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8001/health', timeout=3).status == 200 else 1)"]
      interval    = 15
      timeout     = 5
      retries     = 3
      startPeriod = 15
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.similaridade.name
        awslogs-region        = var.aws_region
        awslogs-stream-prefix = "similaridade"
      }
    }
  }])
}

resource "aws_ecs_service" "similaridade" {
  name            = "${var.name}-similaridade"
  cluster         = var.cluster_name
  task_definition = aws_ecs_task_definition.similaridade.arn
  desired_count   = var.similaridade_desired_count
  launch_type     = "FARGATE"

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = var.public_subnet_ids
    security_groups  = [aws_security_group.similaridade.id]
    assign_public_ip = true # sem NAT: precisa de IP público só para puxar a imagem do ECR
  }

  service_registries {
    registry_arn = var.similaridade_registry_arn
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
}
