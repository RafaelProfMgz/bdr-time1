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

# Um target group só pode ser usado por um serviço depois de associado a um listener. Esta regra
# casa apenas requisições com o cabeçalho abaixo; sem ele, nada muda para os clientes atuais.
resource "aws_lb_listener_rule" "teste" {
  listener_arn = var.listener_arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.nest.arn
  }

  condition {
    http_header {
      http_header_name = "X-Traco-Backend"
      values           = ["nest"]
    }
  }
}

# Troca de tráfego: só existe com listener_habilitado = true. O peso 0 mantém todo o tráfego
# no legado.
resource "aws_lb_listener_rule" "trafego" {
  count        = var.listener_habilitado ? 1 : 0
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
