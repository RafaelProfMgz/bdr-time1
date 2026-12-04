# Central administrativa: como ativar

A tela `/admin` do front e as rotas `GET /admin/custos`, `/admin/uso` e `/admin/saude` da API mostram, só para a
equipe da plataforma:

| Bloco | Fonte | Atualização |
| --- | --- | --- |
| Saúde | Sondas da própria API: banco, Meilisearch, similaridade, processamento, armazenamento e fila (com a DLQ) | Na hora (cache de 10 s; a tela relê a cada 30 s) |
| Custos | AWS Cost Explorer: total do mês, custo por serviço, custo diário de 30 dias e previsão de fechamento | Algumas vezes por dia, com até 24 h de atraso (cache de `CUSTO_CACHE_MINUTOS`, padrão 6 h) |
| Uso | CloudWatch: CPU e rede do servidor, fila, bucket e chamadas e tokens do Bedrock | Cache de 1 min; o CloudWatch publica com minutos de atraso e o S3 uma vez por dia |

Tudo é só leitura. A central não liga, desliga nem escala nada.

## O que entra no custo

- **Uso bruto, antes dos créditos.** A conta tem créditos da AWS que zeram o custo líquido (e uma assinatura de valor
  fixo que não é do Traço). Por isso o filtro pega só `RECORD_TYPE = Usage`: créditos, assinaturas e impostos ficam
  de fora. O número mostra quanto o Traço consome, não quanto será cobrado.
- **Só os serviços do Traço.** A conta é compartilhada e o usuário do evento não pode pôr tag nos recursos. O custo
  é filtrado por serviço (lista em `backend/src/modules/admin/domain/admin.ts`, `SERVICOS_DO_TRACO`). Isso tira os
  serviços que o Traço não usa, mas **outro projeto que use os mesmos serviços entra na soma**. A tela avisa.

Para isolar de verdade: alguém com acesso ao Billing ativa uma tag de alocação de custo (ex.: `projeto=traco`)
e o deploy passa a marcar os recursos com ela. Isso fica para depois.

## 1. Quem abre a central

`ADMIN_PLATAFORMA_UIDS`: UIDs do Firebase separados por vírgula. Vazio fecha a central para todo mundo (403).
O UID aparece no console do Firebase, em Authentication › Users, coluna "User UID". Use o UID e não o e-mail:
o UID não muda e não é escolhido pelo usuário.

Esse acesso é da **plataforma**, não das empresas. O grupo `admin` de uma empresa cliente não abre a central.

## 2. Permissão na AWS (só leitura)

As ações abaixo não aceitam restrição por recurso, então a política usa `"Resource": "*"`. Nenhuma delas altera nada.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CentralAdministrativaLeitura",
      "Effect": "Allow",
      "Action": ["ce:GetCostAndUsage", "ce:GetCostForecast", "cloudwatch:GetMetricData"],
      "Resource": "*"
    }
  ]
}
```

O Cost Explorer precisa estar habilitado na conta (Billing › Cost Explorer). A primeira ativação leva até 24 h para
ter dados.

### Na EC2 (deploy atual, `scripts/deploy-ec2.sh`)

A EC2 não tem role IAM, e as variáveis `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` do compose são as do MinIO.
A central usa então a mesma chave IAM do Bedrock (`BEDROCK_AWS_ACCESS_KEY_ID`/`SECRET`), que já está no segredo
`traco-hml/ec2-env`. O usuário dessa chave já tem `ce:GetCostAndUsage`, `ce:GetCostForecast` e
`cloudwatch:GetMetricData` (conferido com `aws iam simulate-principal-policy` em 04/12/2026). Não há chave nova.

Acrescente ao segredo (o `guardar-env` substitui tudo, então parta do `.env` atual) e rode o deploy de novo:

```bash
ADMIN_PLATAFORMA_UIDS=<uid1>,<uid2>
CUSTO_ORCAMENTO_MENSAL_USD=100              # opcional: percentual gasto e previsão contra o orçamento
MONITOR_EC2_INSTANCIA=<id da traco-hml-app>  # opcional: CPU e rede do servidor (i-...)
```

Para separar as permissões no futuro, crie um usuário só com a política acima e ponha a chave dele em
`ADMIN_AWS_ACCESS_KEY_ID`/`ADMIN_AWS_SECRET_ACCESS_KEY`, que têm prioridade sobre a do Bedrock.

Na EC2 o armazenamento é o MinIO e a fila é o ElasticMQ, ambos dentro da instância. As métricas de S3 e SQS do
CloudWatch aparecem como *sem dados*. O estado da fila e da DLQ continua na aba Saúde, que lê o ElasticMQ direto.

### No ECS (quando `ecs_ativo = true`)

A política já está na task role da API (`infra/modules/ecs/iam.tf`), junto com `sqs:GetQueueAttributes` na DLQ.
Não há chave para guardar. Defina no `terraform.tfvars`, que fica fora do Git:

```hcl
admin_plataforma_uids      = ["<uid1>", "<uid2>"]
custo_orcamento_mensal_usd = "50"
```

## 3. Alerta por e-mail (AWS Budgets, opcional)

`infra/envs/hml/budgets.tf` cria um orçamento mensal com o mesmo filtro por serviço e avisos em 80% e 100% do gasto
real e em 100% da previsão. Ele só existe com `orcamento_alerta_emails` e `custo_orcamento_mensal_usd` preenchidos.
Ele também conta só o uso bruto (`cost_types` sem créditos, assinaturas nem impostos). Aplicar exige
`budgets:ModifyBudget` e `budgets:ViewBudget`, que o usuário do evento não tem; quem tiver aplica:

```bash
terraform -chdir=infra/envs/hml plan -target=aws_budgets_budget.mensal
```

## Variáveis da API

| Variável | Padrão | O quê |
| --- | --- | --- |
| `ADMIN_PLATAFORMA_UIDS` | vazio (fechada) | UIDs do Firebase da equipe, separados por vírgula |
| `ADMIN_AWS_ACCESS_KEY_ID` / `ADMIN_AWS_SECRET_ACCESS_KEY` | a chave `BEDROCK_AWS_*`; sem ela, a cadeia padrão do SDK | Chave só de leitura; as duas juntas ou nenhuma |
| `CUSTO_ORCAMENTO_MENSAL_USD` | vazio | Orçamento de uso em dólar, até duas casas (`100` ou `49.90`) |
| `CUSTO_CACHE_MINUTOS` | `360` | Minutos entre leituras do Cost Explorer (1 a 1440) |
| `CUSTO_SERVICOS` | `SERVICOS_DO_TRACO` | Troca a lista de serviços somados (nomes da dimensão SERVICE do Cost Explorer, separados por vírgula) |
| `MONITOR_EC2_INSTANCIA` | vazio | ID da instância (`i-...`) para CPU e rede |

## Quanto custa

- Cost Explorer: US$ 0,01 por chamada. São duas por leitura (custo diário e previsão). Com o cache de 6 h e uma
  instância da API, dá cerca de US$ 2,40 por mês. Cada tarefa da API tem cache próprio: duas tarefas dobram o valor.
- CloudWatch `GetMetricData`: US$ 0,01 a cada mil métricas. A central lê até 12 métricas por minuto enquanto alguém
  está com a tela aberta (a tela para de consultar com a aba escondida), na ordem de centavos por mês.
