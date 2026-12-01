# VPC com 2 subnets públicas (ALB e tarefas ECS) e 2 privadas (RDS).
#
# Para economizar no MVP não há NAT Gateway: as tarefas ECS ficam em subnet pública com IP
# público para alcançar ECR, SQS e Secrets Manager, mas os security groups só aceitam tráfego
# vindo do ALB (API) ou da API e do worker (serviços internos). O RDS fica isolado nas subnets privadas.

variable "name" { type = string }
variable "cidr" { type = string }
variable "api_port" {
  description = "Porta da API NestJS (a mesma do target group do ALB)."
  type        = number
  default     = 8000
}
variable "similaridade_port" {
  type    = number
  default = 8001
}
variable "processamento_port" {
  type    = number
  default = 8002
}

data "aws_availability_zones" "available" {
  state = "available"
}

locals {
  azs = slice(data.aws_availability_zones.available.names, 0, 2)
}

resource "aws_vpc" "this" {
  cidr_block           = var.cidr
  enable_dns_hostnames = true
  enable_dns_support   = true
  tags                 = { Name = var.name }
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id
  tags   = { Name = var.name }
}

resource "aws_subnet" "public" {
  count                   = 2
  vpc_id                  = aws_vpc.this.id
  cidr_block              = cidrsubnet(var.cidr, 8, count.index)
  availability_zone       = local.azs[count.index]
  map_public_ip_on_launch = false
  tags                    = { Name = "${var.name}-public-${count.index}" }
}

resource "aws_subnet" "private" {
  count             = 2
  vpc_id            = aws_vpc.this.id
  cidr_block        = cidrsubnet(var.cidr, 8, count.index + 10)
  availability_zone = local.azs[count.index]
  tags              = { Name = "${var.name}-private-${count.index}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.this.id
  }
  tags = { Name = "${var.name}-public" }
}

resource "aws_route_table_association" "public" {
  count          = 2
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

# Subnets privadas usam a tabela principal da VPC (sem rota para a internet).

resource "aws_security_group" "alb" {
  name        = "${var.name}-alb"
  description = "Entrada HTTP/HTTPS publica no ALB"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# Cada processo tem o seu grupo. A saída é por CIDR da VPC (portas internas) e 443 (ECR, logs,
# Secrets Manager, S3, SQS, Bedrock, Transcribe e Firebase). Não há regra de saída que referencie outro grupo:
# o RDS e o Meilisearch referenciam estes grupos na entrada, e regras inline nos dois lados
# criariam dependência circular.

# API NestJS. O grupo era o `ecs` compartilhado do legado; o nome e a descrição ficam como estavam
# porque mudar qualquer um dos dois recria o grupo, e o RDS e o Meilisearch o referenciam.
resource "aws_security_group" "api" {
  name        = "${var.name}-ecs"
  description = "Tarefas ECS: entrada apenas do ALB"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port       = var.api_port
    to_port         = var.api_port
    protocol        = "tcp"
    security_groups = [aws_security_group.alb.id]
  }
  egress {
    description = "AWS e Firebase"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    description = "RDS"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
  egress {
    description = "Meilisearch"
    from_port   = 7700
    to_port     = 7700
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
  egress {
    description = "Similaridade"
    from_port   = var.similaridade_port
    to_port     = var.similaridade_port
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
  egress {
    description = "Processamento"
    from_port   = var.processamento_port
    to_port     = var.processamento_port
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
}

moved {
  from = aws_security_group.ecs
  to   = aws_security_group.api
}

# Worker: sem entrada. Banco, similaridade e processamento.
resource "aws_security_group" "worker" {
  name        = "${var.name}-worker"
  description = "Worker NestJS: sem entrada; saida para RDS, similaridade, processamento e HTTPS"
  vpc_id      = aws_vpc.this.id

  egress {
    description = "AWS (SQS, S3, ECR, logs)"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    description = "RDS"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
  egress {
    description = "Similaridade"
    from_port   = var.similaridade_port
    to_port     = var.similaridade_port
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
  egress {
    description = "Processamento"
    from_port   = var.processamento_port
    to_port     = var.processamento_port
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
}

# Indexador (tarefa agendada): sem entrada. Banco e Meilisearch.
resource "aws_security_group" "indexador" {
  name        = "${var.name}-indexador"
  description = "Indexador: sem entrada; saida para RDS, Meilisearch e HTTPS"
  vpc_id      = aws_vpc.this.id

  egress {
    description = "ECR, logs e Secrets Manager"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    description = "RDS"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
  egress {
    description = "Meilisearch"
    from_port   = 7700
    to_port     = 7700
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
}

# Migração Prisma (tarefa disparada pelo usuário): sem entrada. Só o banco.
resource "aws_security_group" "migrate" {
  name        = "${var.name}-migrate"
  description = "Migracao Prisma: sem entrada; saida para RDS e HTTPS"
  vpc_id      = aws_vpc.this.id

  egress {
    description = "ECR, logs e Secrets Manager"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    description = "RDS"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = [var.cidr]
  }
}

# Similaridade: interno, sem ALB. Entrada só da API e do worker; saída só HTTPS (ECR e logs).
# A descrição ficou como no módulo `nest` de onde o grupo veio: mudá-la recria o grupo.
resource "aws_security_group" "similaridade" {
  name        = "${var.name}-similaridade"
  description = "Ranking: entrada apenas da API NestJS; saida so HTTPS (ECR e logs)"
  vpc_id      = aws_vpc.this.id

  ingress {
    description     = "API e worker"
    from_port       = var.similaridade_port
    to_port         = var.similaridade_port
    protocol        = "tcp"
    security_groups = [aws_security_group.api.id, aws_security_group.worker.id]
  }
  egress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# Processamento (PDF, planilhas e texto): interno, sem ALB. Entrada só da API e do worker.
# A saída HTTPS cobre o ECR e os logs.
resource "aws_security_group" "processamento" {
  name        = "${var.name}-processamento"
  description = "Processamento: entrada apenas da API e do worker; saida so HTTPS"
  vpc_id      = aws_vpc.this.id

  ingress {
    description     = "API e worker"
    from_port       = var.processamento_port
    to_port         = var.processamento_port
    protocol        = "tcp"
    security_groups = [aws_security_group.api.id, aws_security_group.worker.id]
  }
  egress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "rds" {
  name        = "${var.name}-rds"
  description = "Postgres: entrada apenas das tarefas ECS"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port = 5432
    to_port   = 5432
    protocol  = "tcp"
    security_groups = [
      aws_security_group.api.id,
      aws_security_group.worker.id,
      aws_security_group.indexador.id,
      aws_security_group.migrate.id,
    ]
  }
}

resource "aws_security_group" "meili" {
  name        = "${var.name}-meili"
  description = "Meilisearch: entrada apenas das tarefas ECS do backend"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port       = 7700
    to_port         = 7700
    protocol        = "tcp"
    security_groups = [aws_security_group.api.id, aws_security_group.indexador.id]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "efs" {
  name        = "${var.name}-efs"
  description = "EFS dos dados do Meilisearch: NFS apenas do Meilisearch"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port       = 2049
    to_port         = 2049
    protocol        = "tcp"
    security_groups = [aws_security_group.meili.id]
  }
}

output "vpc_id" { value = aws_vpc.this.id }
output "api_port" { value = var.api_port }
output "public_subnet_ids" { value = aws_subnet.public[*].id }
output "private_subnet_ids" { value = aws_subnet.private[*].id }
output "alb_sg_id" { value = aws_security_group.alb.id }
output "api_sg_id" { value = aws_security_group.api.id }
output "worker_sg_id" { value = aws_security_group.worker.id }
output "indexador_sg_id" { value = aws_security_group.indexador.id }
output "migrate_sg_id" { value = aws_security_group.migrate.id }
output "similaridade_sg_id" { value = aws_security_group.similaridade.id }
output "processamento_sg_id" { value = aws_security_group.processamento.id }
output "rds_sg_id" { value = aws_security_group.rds.id }
output "meili_sg_id" { value = aws_security_group.meili.id }
output "efs_sg_id" { value = aws_security_group.efs.id }
