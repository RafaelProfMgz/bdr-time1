# VPC com 2 subnets públicas (ALB e tarefas ECS) e 2 privadas (RDS).
#
# Para economizar no MVP não há NAT Gateway: as tarefas ECS ficam em subnet pública com IP
# público para alcançar ECR, SQS e Secrets Manager, mas o security group só aceita tráfego
# vindo do ALB. O RDS fica isolado nas subnets privadas.

variable "name" { type = string }
variable "cidr" { type = string }
variable "nest_habilitado" {
  description = "Cria as regras de entrada do NestJS no RDS e no Meilisearch. Falso: os grupos ficam como antes."
  type        = bool
  default     = false
}
variable "nest_sg_id" {
  description = "Security group da API NestJS autorizado a abrir conexão com o RDS e o Meilisearch. Só é lido com nest_habilitado = true."
  type        = string
  default     = ""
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

resource "aws_security_group" "ecs" {
  name        = "${var.name}-ecs"
  description = "Tarefas ECS: entrada apenas do ALB"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port       = 8000
    to_port         = 8000
    protocol        = "tcp"
    security_groups = [aws_security_group.alb.id]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "rds" {
  name        = "${var.name}-rds"
  description = "Postgres: entrada apenas das tarefas ECS"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.ecs.id]
  }
  dynamic "ingress" {
    for_each = var.nest_habilitado ? [var.nest_sg_id] : []
    content {
      description     = "API NestJS"
      from_port       = 5432
      to_port         = 5432
      protocol        = "tcp"
      security_groups = [ingress.value]
    }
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
    security_groups = [aws_security_group.ecs.id]
  }
  dynamic "ingress" {
    for_each = var.nest_habilitado ? [var.nest_sg_id] : []
    content {
      description     = "API NestJS"
      from_port       = 7700
      to_port         = 7700
      protocol        = "tcp"
      security_groups = [ingress.value]
    }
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
output "public_subnet_ids" { value = aws_subnet.public[*].id }
output "private_subnet_ids" { value = aws_subnet.private[*].id }
output "alb_sg_id" { value = aws_security_group.alb.id }
output "ecs_sg_id" { value = aws_security_group.ecs.id }
output "rds_sg_id" { value = aws_security_group.rds.id }
output "meili_sg_id" { value = aws_security_group.meili.id }
output "efs_sg_id" { value = aws_security_group.efs.id }
