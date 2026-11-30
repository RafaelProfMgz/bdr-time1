# Security groups novos. As regras inline dos grupos existentes não mudam; o módulo de rede
# apenas inclui o grupo `nest` como origem permitida no RDS (5432) e no Meilisearch (7700).
resource "aws_security_group" "nest" {
  name        = "${var.name}-nest"
  description = "API NestJS: entrada do ALB; saida so para RDS, Meilisearch, ranking e HTTPS"
  vpc_id      = var.vpc_id

  ingress {
    from_port       = 8001
    to_port         = 8001
    protocol        = "tcp"
    security_groups = [var.alb_sg_id]
  }
}

# A saída do `nest` é toda por regras próprias, sem bloco `egress` inline: o RDS e o Meilisearch
# já referenciam o `nest` na entrada, e regras inline nos dois lados criam dependência circular.
# O mesmo vale para a entrada do `similaridade` vinda do `nest`.
resource "aws_security_group" "similaridade" {
  name        = "${var.name}-similaridade"
  description = "Ranking: entrada apenas da API NestJS; saida so HTTPS (ECR e logs)"
  vpc_id      = var.vpc_id

  egress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_vpc_security_group_ingress_rule" "similaridade_do_nest" {
  security_group_id            = aws_security_group.similaridade.id
  referenced_security_group_id = aws_security_group.nest.id
  from_port                    = 8001
  to_port                      = 8001
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "nest_para_similaridade" {
  security_group_id            = aws_security_group.nest.id
  referenced_security_group_id = aws_security_group.similaridade.id
  from_port                    = 8001
  to_port                      = 8001
  ip_protocol                  = "tcp"
}

# HTTPS: ECR, logs, Secrets Manager, S3, SQS e Firebase.
resource "aws_vpc_security_group_egress_rule" "nest_https" {
  security_group_id = aws_security_group.nest.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "nest_para_rds" {
  security_group_id            = aws_security_group.nest.id
  referenced_security_group_id = var.rds_sg_id
  from_port                    = 5432
  to_port                      = 5432
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "nest_para_meili" {
  security_group_id            = aws_security_group.nest.id
  referenced_security_group_id = var.meili_sg_id
  from_port                    = 7700
  to_port                      = 7700
  ip_protocol                  = "tcp"
}
