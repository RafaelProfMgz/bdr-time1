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
- **Só o Traço, até onde a conta deixa.** A conta AWS é compartilhada com outros projetos. Sem tag, a central
  filtra por serviço (`SERVICOS_DO_TRACO` em `backend/src/modules/admin/domain/admin.ts`) e pela região do ambiente
  (`AWS_REGION`, us-east-1). Isso tira os projetos de outras regiões, mas **outro projeto nos mesmos serviços e na
  mesma região entra na soma** (um banco RDS que não é do Traço, por exemplo). A tela avisa.
- **Previsão de fechamento.** Vem do `GetCostForecast` da AWS. Com poucos dias de histórico ela erra muito e reage
  pouco ao filtro. Trate como ordem de grandeza.

### Tag de custo `projeto=traco`

Os recursos do Traço já têm a tag `projeto=traco` (posta em 04/12/2026): a instância `traco-hml-app`, o volume, o
IP elástico e a interface de rede dela, o bucket de documentos, a fila e a DLQ, os dois repositórios do ECR e os
segredos `traco-hml/*`. O Terraform ignora a chave `projeto` (`ignore_tags` em `infra/envs/hml/versions.tf`) para não
apagá-la. Recurso novo do Traço precisa receber a tag à mão:

```bash
aws resourcegroupstaggingapi tag-resources --tags projeto=traco --resource-arn-list <arn>
```

Falta **um passo de quem administra o Billing da conta** (o usuário do evento não tem
`ce:UpdateCostAllocationTagsStatus`): em Billing › Cost allocation tags, ativar a tag `projeto`. A tag só vale para
custos a partir da ativação e leva até 24 h para aparecer; quem ativa pode pedir o preenchimento retroativo
(*backfill*) na mesma tela.

Depois disso, ponha `CUSTO_TAG=projeto=traco` no segredo `traco-hml/ec2-env` (ou `custo_tag` no `terraform.tfvars`)
e rode o deploy. A central passa a somar só os recursos com a tag, e o alerta do Budgets também.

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
CUSTO_TAG=projeto=traco                     # só depois de ativar a tag no Billing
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

`infra/envs/hml/budgets.tf` cria um orçamento mensal com o mesmo filtro da central (serviço, região e, com `custo_tag`, a tag) e avisos em 80% e 100% do gasto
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
| `CUSTO_REGIOES` | `AWS_REGION` | Regiões somadas, separadas por vírgula (`us-east-1`, `global`) |
| `CUSTO_TAG` | vazio | Tag de custo `chave=valor` (`projeto=traco`). Preenchida, a central soma só os recursos com ela |
| `CUSTO_SERVICOS` | `SERVICOS_DO_TRACO` | Troca a lista de serviços somados (nomes da dimensão SERVICE do Cost Explorer, separados por vírgula) |
| `MONITOR_EC2_INSTANCIA` | vazio | ID da instância (`i-...`) para CPU e rede |

## Quanto custa

- Cost Explorer: US$ 0,01 por chamada. São duas por leitura (custo diário e previsão). Com o cache de 6 h e uma
  instância da API, dá cerca de US$ 2,40 por mês. Cada tarefa da API tem cache próprio: duas tarefas dobram o valor.
- CloudWatch `GetMetricData`: US$ 0,01 a cada mil métricas. A central lê até 12 métricas por minuto enquanto alguém
  está com a tela aberta (a tela para de consultar com a aba escondida), na ordem de centavos por mês.
