# Serviços Python privados: similaridade (ranking) e processamento (PDF, planilhas, transcrição).
# Sem ALB. Endereço interno pela Cloud Map (serviços criados pela CLI, como o do Meilisearch).
# Os security groups aceitam só a API e o worker. Nenhum dos dois tem task role: não acessam
# banco, S3, SQS nem segredos.

resource "aws_cloudwatch_log_group" "similaridade" {
  name              = "/ecs/${var.name}-similaridade"
  retention_in_days = 30
}

resource "aws_cloudwatch_log_group" "processamento" {
  name              = "/ecs/${var.name}-processamento"
  retention_in_days = 30
}

resource "aws_ecs_task_definition" "similaridade" {
  family                   = "${var.name}-similaridade"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.similaridade_cpu
  memory                   = var.similaridade_memory
  execution_role_arn       = aws_iam_role.execution["similaridade"].arn

  container_definitions = jsonencode([{
    name         = "similaridade"
    image        = var.similaridade_image
    essential    = true
    stopTimeout  = 30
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
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.similaridade.arn
  desired_count   = var.similaridade_desired_count
  launch_type     = "FARGATE"

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = local.subnets
    security_groups  = [var.similaridade_sg_id]
    assign_public_ip = true # sem NAT: IP público só para puxar a imagem do ECR
  }

  service_registries {
    registry_arn = var.similaridade_registry_arn
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
}

# A transcrição (faster-whisper em CPU) e a leitura de PDF pedem mais CPU e memória que o resto.
resource "aws_ecs_task_definition" "processamento" {
  family                   = "${var.name}-processamento"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.processamento_cpu
  memory                   = var.processamento_memory
  execution_role_arn       = aws_iam_role.execution["processamento"].arn

  container_definitions = jsonencode([{
    name         = "processamento"
    image        = var.processamento_image
    essential    = true
    stopTimeout  = var.processamento_stop_timeout
    portMappings = [{ containerPort = 8002, protocol = "tcp" }]
    environment = [
      { name = "PROCESSAMENTO_WHISPER_MODEL", value = var.whisper_model },
    ]
    healthCheck = {
      command     = ["CMD", "python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8002/health', timeout=3).status == 200 else 1)"]
      interval    = 15
      timeout     = 5
      retries     = 3
      startPeriod = 30
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.processamento.name
        awslogs-region        = var.aws_region
        awslogs-stream-prefix = "processamento"
      }
    }
  }])
}

resource "aws_ecs_service" "processamento" {
  name            = "${var.name}-processamento"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.processamento.arn
  desired_count   = var.processamento_desired_count
  launch_type     = "FARGATE"

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = local.subnets
    security_groups  = [var.processamento_sg_id]
    assign_public_ip = true
  }

  service_registries {
    registry_arn = var.processamento_registry_arn
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
}
