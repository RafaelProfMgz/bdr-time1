resource "aws_lb_target_group" "nest" {
  name                 = "${var.name}-nest"
  port                 = 8001
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = var.vpc_id
  deregistration_delay = 30

  health_check {
    path                = var.nest_alb_health_path
    matcher             = "200"
    interval            = 15
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

# O ECS só aceita um target group associado a um listener. Duas regras mutuamente exclusivas:
#
# - `teste` existe só com cidrs_teste preenchida. Casa o cabeçalho X-Traco-Backend: nest E o IP
#   de origem dentro dos CIDRs (o ALB é a borda, então o IP é o do cliente e não pode ser forjado
#   pelo cabeçalho X-Forwarded-For). Sem CIDR, sem regra.
# - `ancora` existe sem CIDRs. Nunca casa: exige um caminho reservado E o IP de origem
#   192.0.2.1/32 (TEST-NET-1, RFC 5737, não roteado na internet). Serve só para o ECS aceitar
#   o target group.
resource "aws_lb_listener_rule" "teste" {
  count        = length(var.cidrs_teste) > 0 ? 1 : 0
  listener_arn = var.listener_arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.nest.arn
  }

  condition {
    source_ip {
      values = var.cidrs_teste
    }
  }

  condition {
    http_header {
      http_header_name = "X-Traco-Backend"
      values           = ["nest"]
    }
  }
}

resource "aws_lb_listener_rule" "ancora" {
  count        = length(var.cidrs_teste) == 0 ? 1 : 0
  listener_arn = var.listener_arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.nest.arn
  }

  condition {
    path_pattern {
      values = ["/__nest-sem-trafego__"]
    }
  }

  condition {
    source_ip {
      values = ["192.0.2.1/32"]
    }
  }
}

# Troca de tráfego: decisão explícita. Só existe com listener_habilitado = true E peso_trafego > 0.
# Sem as duas condições nenhuma requisição chega ao NestJS por esta regra.
resource "aws_lb_listener_rule" "trafego" {
  count        = var.listener_habilitado && var.peso_trafego > 0 ? 1 : 0
  listener_arn = var.listener_arn
  priority     = 20

  action {
    type = "forward"
    forward {
      target_group {
        arn    = var.legacy_target_group_arn
        weight = 100 - var.peso_trafego
      }
      target_group {
        arn    = aws_lb_target_group.nest.arn
        weight = var.peso_trafego
      }
    }
  }

  condition {
    path_pattern {
      values = ["/*"]
    }
  }
}
