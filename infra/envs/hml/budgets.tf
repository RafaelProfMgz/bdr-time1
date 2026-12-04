# Alerta de custo do AWS Budgets (risco "Custo da AWS durante o evento", docs/PLANEJAMENTO-MVP.md).
# Só existe com orcamento_alerta_emails e custo_orcamento_mensal_usd preenchidos. O usuário do evento não tem
# budgets:ModifyBudget (conferido em 04/12/2026): quem tiver a permissão aplica este arquivo.
#
# Mesmo filtro da central (backend/src/modules/admin/domain/admin.ts): serviços do Traço na região do ambiente e,
# com custo_tag preenchida, só os recursos com a tag. Sem a tag, outro projeto nos mesmos serviços e região entra na soma.
locals {
  orcamento_ativo = length(var.orcamento_alerta_emails) > 0 && var.custo_orcamento_mensal_usd != ""

  servicos_do_traco = [
    "Amazon Elastic Compute Cloud - Compute",
    "EC2 - Other",
    "Amazon Simple Storage Service",
    "Amazon Simple Queue Service",
    "Amazon Bedrock",
    "Amazon Transcribe",
    "Amazon EC2 Container Registry (ECR)",
    "AWS Secrets Manager",
    "Amazon Elastic Container Service",
    "Amazon Relational Database Service",
    "Amazon Elastic File System",
    "Amazon Elastic Load Balancing",
    "Amazon Virtual Private Cloud",
    "AmazonCloudWatch",
    "AWS Cost Explorer",
  ]
}

resource "aws_budgets_budget" "mensal" {
  count        = local.orcamento_ativo ? 1 : 0
  name         = "${local.name}-mensal"
  budget_type  = "COST"
  limit_amount = var.custo_orcamento_mensal_usd
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "Service"
    values = local.servicos_do_traco
  }

  cost_filter {
    name   = "Region"
    values = [var.aws_region]
  }

  dynamic "cost_filter" {
    for_each = var.custo_tag == "" ? [] : [var.custo_tag]
    content {
      name   = "TagKeyValue"
      values = ["user:${replace(cost_filter.value, "=", "$")}"]
    }
  }

  # Uso bruto, como na central: com os créditos do evento o custo líquido fica perto de zero.
  cost_types {
    include_credit       = false
    include_refund       = false
    include_subscription = false
    include_tax          = false
    include_upfront      = false
    include_support      = false
  }

  # 80% e 100% do gasto real, e 100% da previsão de fechamento.
  dynamic "notification" {
    for_each = [
      { tipo = "ACTUAL", limiar = 80 },
      { tipo = "ACTUAL", limiar = 100 },
      { tipo = "FORECASTED", limiar = 100 },
    ]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value.limiar
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value.tipo
      subscriber_email_addresses = var.orcamento_alerta_emails
    }
  }
}
