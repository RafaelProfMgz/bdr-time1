# Runbook: API NestJS e ranking na AWS (homologação)

Tudo aqui é desligado por padrão. Com `nest_habilitado = false` (padrão) o `terraform plan` não
mostra mudança no ambiente atual. Quem roda `terraform apply` e os comandos `aws` é a pessoa
responsável pelo ambiente.

## O que existe quando habilitado

| Recurso | Detalhe |
| --- | --- |
| ECR `traco-hml-nest` e `traco-hml-similaridade` | Tags imutáveis, uma por SHA de commit |
| Serviço ECS `traco-hml-nest` | 2 tarefas Fargate, uma por zona, atrás do target group `traco-hml-nest` no ALB existente |
| Serviço ECS `traco-hml-similaridade` | 2 tarefas, sem ALB. Endereço interno `http://similaridade.<namespace>:8001` (Cloud Map) |
| Security groups | `nest`: entrada 8001 só do ALB; saída 5432 só para o RDS, 7700 só para o Meilisearch, 8001 só para o `similaridade` e 443. `similaridade`: entrada 8001 só do `nest`, saída só 443. O grupo `ecs` do legado não é usado. O módulo de rede inclui o `nest` como origem permitida nos grupos do RDS e do Meilisearch (uma regra de entrada a mais em cada) só com `nest_habilitado = true`; desligado, os grupos não mudam |
| IAM | `nest-execution` (lê só `db-app-password`, `meili-search-key` e a credencial do Firebase), `nest-task` (S3 e SQS como a API legada), `similaridade-execution` (só ECR e logs). O ranking não tem task role |
| Logs | `/ecs/traco-hml-nest` e `/ecs/traco-hml-similaridade`, retenção de 30 dias (a mesma do legado) |
| Regra do ALB (prioridade 10) | Necessária para o ECS aceitar o target group. Com `nest_cidrs_teste` vazio (padrão) é uma regra âncora que nunca casa (caminho reservado e IP de origem 192.0.2.1/32, faixa de documentação não roteada): o NestJS não recebe tráfego. Com CIDRs preenchidos, a regra encaminha ao NestJS só quando o IP de origem está nesses CIDRs **e** a requisição traz `X-Traco-Backend: nest`. O cabeçalho sozinho não basta |

Sondas: o contêiner usa `/health` (reinicia a tarefa travada). O ALB usa `/health/ready` (tira do
rodízio a tarefa sem banco; se todas falharem, o ALB volta a enviar a todas). `stopTimeout` de 60 s
na API e 30 s no ranking; o ALB drena por 30 s.

A API recebe `SIMILARIDADE_URL`. Confirme que o módulo de planejamento lê essa variável antes
de trocar o tráfego.

## Habilitar em homologação

1. Crie o serviço do ranking na Cloud Map (o usuário de deploy não gerencia a Cloud Map pelo
   Terraform, como no Meilisearch):

   ```bash
   NS_ID=$(aws servicediscovery list-namespaces \
     --query "Namespaces[?Name=='traco-hml.local'].Id" --output text)
   aws servicediscovery create-service --name similaridade --namespace-id "$NS_ID" \
     --dns-config 'RoutingPolicy=MULTIVALUE,DnsRecords=[{Type=A,TTL=10}]' \
     --health-check-custom-config FailureThreshold=1
   ```

2. Em `infra/envs/hml/terraform.tfvars` (fora do Git): `nest_habilitado = true` e
   `similaridade_registry_arn = "<ARN impresso no passo 1>"`.
3. Publique as imagens: `AWS_PROFILE=hackalucas1 ./scripts/publicar-imagens-nest.sh`. Ele cria só
   os repositórios do ECR (apply com `-target`, que pede confirmação), publica as duas imagens
   com o SHA do commit e imprime as tags.
4. Coloque as tags impressas em `nest_image_tag` e `similaridade_image_tag` no `terraform.tfvars`.
5. Confira o plano e aplique: `terraform -chdir=infra/envs/hml plan`, depois `apply`. O plano
   deve criar recursos novos e alterar só duas regras de entrada: o RDS (5432) e o Meilisearch
   (7700) ganham o grupo `nest` como origem. Os demais módulos só ganham outputs.
6. Para validar pelo ALB, libere só o seu IP público: `nest_cidrs_teste = ["<seu-ip>/32"]` (até 4
   CIDRs, nunca `0.0.0.0/0`) e aplique. Sem esse passo o cabeçalho é ignorado. Depois:

   ```bash
   curl -H 'X-Traco-Backend: nest' "http://$(terraform -chdir=infra/envs/hml output -raw alb_dns_name)/health/ready"
   ```

   Ao terminar, esvazie `nest_cidrs_teste` e aplique: a regra de teste some e volta a âncora.

   Confirme duas tarefas saudáveis no target group `traco-hml-nest` e nas duas zonas.
7. Dimensione o RDS: some `nest_db_pool_max` × tarefas da API NestJS com os pools do legado e
   compare com `max_connections` da instância.

## Trocar o tráfego

Antes: paridade, desempenho e teste de falhas aprovados em homologação (fase 6 do plano).

**Ligar o peso é a troca de tráfego e é decisão do usuário.** Nenhum agente nem rotina liga o
peso. A regra por peso só existe com `nest_listener_habilitado = true` **e** `nest_peso_trafego > 0`;
as duas variáveis precisam ser ligadas juntas (o `validate` recusa uma sem a outra). A regra de
teste por cabeçalho só existe com `nest_cidrs_teste` preenchida.

1. Com o usuário decidido, defina `nest_listener_habilitado = true` e `nest_peso_trafego` pequeno (por exemplo 5).
2. Aumente `nest_peso_trafego` por etapas (por exemplo 5, 25, 50, 100), com `apply` a cada passo.
   Em cada etapa acompanhe 5xx, p95, timeouts e a fila SQS/DLQ.
3. O endereço público não muda. O legado continua rodando durante toda a janela de rollback.

## Reverter

- Tráfego: `nest_peso_trafego = 0` e `nest_listener_habilitado = false`, e `apply` (a regra por peso
  deixa de existir). O legado volta a receber 100%. Vale também editar o peso direto na regra do ALB pelo console, se o `apply` demorar.
- Imagem: volte `nest_image_tag` ou `similaridade_image_tag` ao SHA anterior e aplique. O circuit
  breaker do ECS já reverte sozinho uma implantação que não estabiliza.
- Desligar tudo: `nest_habilitado = false` remove os serviços, a regra e os repositórios do ECR
  (o ECR só é removido se estiver vazio; esvazie antes se quiser removê-lo).
- Antes do rollback do tráfego, registros gravados pelo NestJS precisam ser compatíveis com o
  legado (regra de banco do plano).

## Teste de falhas (checklist)

- Parar uma tarefa por vez (`aws ecs stop-task`) em `traco-hml-nest` e em `traco-hml-similaridade`:
  o serviço continua respondendo e o ECS repõe a tarefa.
- Zerar o ranking (`desired-count 0` temporário): o Planejar responde indisponibilidade explícita, e
  login, CRUD, busca e anexos seguem. Restaure o valor 2.
