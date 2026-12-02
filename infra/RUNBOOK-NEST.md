# Runbook do corte: NestJS substitui o backend Python na AWS (homologação)

> **Estado atual (02/12/2026): o caminho ECS está desligado** (`ecs_ativo = false`, padrão em
> `infra/envs/hml/variables.tf`). O usuário de deploy não pode criar roles IAM, então o `apply` de
> 28/11 parou no meio e deixou RDS e ALB ligados sem uso. Eles foram apagados, assim como os
> segredos do ECS (`module.secrets`, também sob `ecs_ativo`). Rede, S3, SQS e ECR continuam. O backend roda na EC2 `traco-hml-app` (t3.medium,
> `scripts/deploy-ec2.sh`), com os segredos próprios `traco-hml/ec2-env` e `traco-hml/ec2-ssh-key`.
>
> Para religar: alguém com permissão de IAM põe `ecs_ativo = true` no `terraform.tfvars` e roda o
> `plan` completo antes de tudo. O código mudou desde o último `apply`: o plan cria security
> groups, repositórios e segredos (senhas novas), e propõe recriar o bucket S3 (barrado pelo
> `prevent_destroy`; revise antes). Depois, ligue a variável do repositório `ECS_ATIVO=true` para o
> `deploy-backend.yml` voltar a rodar. O snapshot `traco-hml-final` foi apagado em 02/12/2026 (o
> banco não tinha uso); o RDS volta vazio.

Não há convivência. O backend Python deixa de existir e o NestJS sobe no lugar dele, no mesmo
serviço ECS, atrás do mesmo target group e do mesmo endereço público (porta 8000). Este runbook
só vale junto com o PR do corte do código: aplicar o Terraform sem as imagens novas no ECR não
funciona, e publicar as imagens sem o Terraform não troca nada.

**Tudo aqui é executado pelo usuário.** Nenhum agente roda `terraform apply`, `aws` que altere
algo, nem a migração. Só o workflow `deploy-backend.yml` dispara a tarefa `migrate`, nos deploys
depois do corte e com aprovação no environment `producao` (seção "Deploy pelo GitHub Actions").

## O que o apply faz

| Recurso | Mudança |
| --- | --- |
| Serviço ECS `traco-hml-api` | Mesmo serviço, mesmo target group `traco-hml-api` e mesmo ALB. Passa a rodar a imagem do NestJS (porta 8000, 2 tarefas). O ALB sonda `/health/ready` (o target group muda de `/health` para `/health/ready`). O contêiner usa `/health`. `stopTimeout` 60 s, deploy rolante com circuit breaker |
| Serviço ECS `traco-hml-worker` | Mesmo serviço. Roda `node dist/src/worker/main.js` com `WORKER_NEST_ATIVO=true`, 1 tarefa, imagem da API |
| Agendamento `traco-hml-indexador` (EventBridge Scheduler) | Roda a tarefa `traco-hml-indexador` com `--uma-vez` a cada 5 minutos (`indexador_intervalo_minutos`). A trava `pg_try_advisory_lock` do indexador impede duas execuções ao mesmo tempo: quem não obtém a trava sai com 0. O serviço contínuo do indexador Python é removido |
| Serviço ECS `traco-hml-similaridade` | 1 tarefa (`similaridade_desired_count`), sem ALB, `http://similaridade.<namespace>:8001` (Cloud Map). Já existia no módulo `nest` e muda de endereço no Terraform com `moved`, sem recriar |
| Serviço ECS `traco-hml-processamento` | 1 tarefa de 1 vCPU e 2 GB, sem ALB, `http://processamento.<namespace>:8002` (Cloud Map). PDF, planilhas e texto |
| Tarefa ECS `traco-hml-migrate` | Imagem do Prisma. Só a definição existe; quem a executa é você |
| Security groups | `ecs` vira o SG dedicado da API (mesmo nome na AWS, saída restrita a 443 e às portas internas da VPC). Novos: `worker`, `indexador`, `migrate`, `processamento`. `similaridade` e `processamento` aceitam entrada só da API e do worker. O RDS aceita 5432 da API, do worker, do indexador e da migração. O Meilisearch aceita 7700 da API e do indexador |
| IAM | Uma execution role por serviço, cada uma lendo só os segredos que o contêiner recebe (o indexador lê `traco-hml/db-indexador-password`, não o segredo do dono). Task roles: API (S3, SQS envio, Bedrock `InvokeModel` só no perfil `us.amazon.nova-2-lite-v1:0`, Transcribe `StartStreamTranscription`), worker (S3, SQS consumo), Meilisearch (EFS). Indexador, migração, similaridade e processamento não têm task role. Similaridade e processamento não leem segredo nenhum |
| ECR | `traco-hml-api`, `-indexador`, `-similaridade`, `-processamento`, `-migrate`, tags imutáveis por SHA. O worker usa a imagem da API. `traco-hml-backend` (Python) e `traco-hml-nest` saem do Terraform sem ser apagados |
| Removidos | Módulo `nest` e o modo de convivência (peso de tráfego, regra por cabeçalho, target group paralelo), serviço do indexador Python, tarefa `meili-init` (era Python), roles `*-ecs-execution`, `*-nest-*` e `*-meili-init-task` |

Custo, Fargate Spot e ARM64: seção "Custos".

Prazo da transcrição: `TRANSCRIBE_TIMEOUT_MS` (330 s por padrão) tem de ficar abaixo do
`idle_timeout` do ALB (360 s em `infra/modules/ecs/main.tf`), senão o ALB corta a conexão antes
de a API responder com erro. A configuração recusa valor acima de 345 s; se subir o
`idle_timeout`, suba esse teto em `backend/src/infra/config/config.ts` junto.

## Antes de começar

- O PR do corte do código está mergeado e você está no commit que vai publicar (`git rev-parse --short HEAD` é a tag das imagens).
- Backup: snapshot manual do RDS.
- O banco está no head do Alembic (`SELECT version_num FROM alembic_version;` devolve `0018`).
- Anote a revisão atual do serviço da API, para o rollback de emergência:

  ```bash
  export AWS_PROFILE=hackalucas1 AWS_REGION=us-east-1
  CLUSTER=traco-hml
  aws ecs describe-services --cluster $CLUSTER --services traco-hml-api \
    --query 'services[0].taskDefinition' --output text
  ```

- O usuário de deploy precisa de permissão para o EventBridge Scheduler (`scheduler:*` no
  agendamento `traco-hml-indexador`), `iam:PassRole` e o IAM dos roles novos. Se o `apply` recusar
  um deles, conceda e repita.
- As chaves do Meilisearch já estão nos segredos `traco-hml/meili-search-key` e
  `traco-hml/meili-index-key` (criadas pela tarefa `meili-init` do Python, que deixa de existir).
  Se um dos dois ainda tiver o valor `pendente-meili-init`, este ambiente nunca rodou a
  `meili-init` e as chaves restritas precisam ser criadas à mão no Meilisearch antes do corte.

## Ordem do corte

### 1. Cloud Map: serviços internos

O usuário de deploy não gerencia a Cloud Map pelo Terraform (como no Meilisearch). Crie os dois
serviços no namespace existente:

```bash
NS_ID=$(aws servicediscovery list-namespaces \
  --query "Namespaces[?Name=='traco-hml.local'].Id" --output text)
for s in similaridade processamento; do
  aws servicediscovery create-service --name "$s" --namespace-id "$NS_ID" \
    --dns-config 'RoutingPolicy=MULTIVALUE,DnsRecords=[{Type=A,TTL=10}]' \
    --health-check-custom-config FailureThreshold=1 --query 'Service.Arn' --output text
done
```

O serviço `similaridade` já existe se o ranking já subiu na convivência: nesse caso o comando
falha com `ServiceAlreadyExists`; use o ARN que já está no `terraform.tfvars`.

Em `infra/envs/hml/terraform.tfvars` (fora do Git), preencha `similaridade_registry_arn` e
`processamento_registry_arn` (modelo em `terraform.tfvars.example`) e remova as variáveis
`nest_*` e `image_tag`, que não existem mais.

### 2. Criar os repositórios do ECR

As tags ainda não existem. O `-target` não as usa, mas a validação exige um SHA qualquer:

```bash
cd infra/envs/hml
export TF_VAR_api_image_tag=0000000 TF_VAR_indexador_image_tag=0000000 \
  TF_VAR_similaridade_image_tag=0000000 TF_VAR_processamento_image_tag=0000000 \
  TF_VAR_migrate_image_tag=0000000
terraform init -backend-config=backend.hcl
terraform apply -target=module.repos
```

O plano mostra só repositórios: `traco-hml-api`, `-indexador`, `-processamento`, `-migrate` novos
e `-similaridade` movido de `module.ecr_similaridade[0]`. Confirme e aplique.

### 3. Publicar as imagens (por SHA)

Na raiz do repositório, com tudo commitado em `backend/`, `indexador/` e `workers/`:

```bash
./scripts/publicar-imagens-nest.sh
```

O script lê os URLs de `terraform output ecr_repositorios`, publica as cinco imagens com o SHA do
commit como tag (as que já existem no ECR são puladas) e imprime as tags. Ele não roda
`terraform apply`.

A imagem `migrate` usa `backend/` como contexto e `backend/prisma/Dockerfile` como arquivo. No
`terraform.tfvars` coloque a tag impressa nas cinco variáveis `*_image_tag` e saia dos
`TF_VAR_*` provisórios (`unset TF_VAR_api_image_tag ...`).

### 4. Preparar a tarefa de migração

O banco está em subnets privadas e só as tarefas ECS o alcançam. Crie só a definição da tarefa
`migrate` e os security groups (a API e o RDS ganham as regras novas; o backend Python continua
atendendo, pois só precisa de 443, 5432 e 7700):

```bash
terraform -chdir=infra/envs/hml apply \
  -target=module.network -target=module.ecs.aws_ecs_task_definition.migrate
```

Leia o plano antes de confirmar: SGs novos, entrada do RDS e do Meilisearch trocada pelos SGs
novos, saída do SG `ecs` restrita, e a definição `traco-hml-migrate`. Nada de serviço ECS.

### 5. Migração do banco existente (`migrate resolve --applied 0_base`)

O banco já tem o schema do Alembic. O Prisma só precisa registrar a `0_base` como aplicada, sem
executar o SQL. Depois, a tarefa `migrate` normal aplica o que for novo (`migrate deploy`) e
mantém a senha do papel `traco_app`.

```bash
SUBNETS=$(aws ec2 describe-subnets --filters "Name=tag:Name,Values=traco-hml-public-*" \
  --query 'Subnets[].SubnetId' --output text | tr '\t' ',')
SG_MIGRATE=$(aws ec2 describe-security-groups --filters Name=group-name,Values=traco-hml-migrate \
  --query 'SecurityGroups[0].GroupId' --output text)
REDE="awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[$SG_MIGRATE],assignPublicIp=ENABLED}"

rodar() { # task-definition, rede, [overrides-json]
  local arn code
  arn=$(aws ecs run-task --cluster "$CLUSTER" --task-definition "$1" --launch-type FARGATE \
    --network-configuration "$2" ${3:+--overrides "$3"} --query 'tasks[0].taskArn' --output text)
  aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$arn"
  code=$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$arn" \
    --query 'tasks[0].containers[0].exitCode' --output text)
  echo "exit code: $code"; [[ "$code" == "0" ]]
}

# 5a. Marca a base como aplicada (uma vez por banco).
CMD='export DATABASE_URL="$(node -e "const u=new URL(\"postgresql://localhost\");u.hostname=process.env.DB_HOST;u.port=process.env.DB_PORT;u.pathname=\"/\"+process.env.DB_NAME;u.username=process.env.DB_USER;u.password=process.env.DB_PASSWORD;process.stdout.write(u.href)")" && exec node_modules/.bin/prisma migrate resolve --applied 0_base --config prisma/prisma.config.ts'
OVERRIDES=$(jq -nc --arg cmd "$CMD" '{containerOverrides:[{name:"migrate",command:["sh","-c",$cmd]}]}')
rodar traco-hml-migrate "$REDE" "$OVERRIDES"

# 5b. Aplica migrações pendentes e define a senha do papel traco_app (comando padrão da imagem).
rodar traco-hml-migrate "$REDE"
```

Confira o resultado nos logs (`/ecs/traco-hml`, prefixo `migrate`):

```bash
aws logs tail /ecs/traco-hml --log-stream-name-prefix migrate --since 30m
```

Os dois devem terminar com exit code 0. O 5a registra a `0_base` como aplicada; o 5b lista as
migrações aplicadas (nenhuma, se não houver novas) e termina com `Senha do papel traco_app
definida.` e a linha equivalente do `traco_indexador`. Se o 5a falhar porque a base já consta como aplicada, siga para o 5b. Falha em
qualquer um: pare aqui, o Terraform dos serviços ainda não foi aplicado e a API Python segue no ar.

As migrações novas precisam continuar compatíveis com o backend Python enquanto ele atende (passo
7 ainda não rodou).

### 6. Plano completo

```bash
terraform -chdir=infra/envs/hml plan -out=corte.tfplan
```

Confira antes de aplicar:

- `aws_ecs_service.api` e `aws_ecs_service.worker`: **atualização no lugar** (`~`), nunca recriação (`-/+`).
- `aws_lb_target_group.api`: só `health_check.path` muda. Recriar o target group derruba o ALB.
- `aws_security_group.api`, `.rds`, `.meili`: atualização no lugar. `aws_security_group.similaridade`: movido, sem recriar.
- Recursos movidos (`module.nest[0]...` para `module.ecs`, `module.network` e `module.repos["similaridade"]`) aparecem como "has moved".
- Destruídos: módulo `nest` (serviço, task definition, target group, regras do ALB, roles), `aws_ecs_service.indexador`, `meili_init` e as roles antigas. O EFS do Meilisearch (`prevent_destroy`), o RDS, o bucket e a fila **não** aparecem.
- Repositórios `traco-hml-backend` e `traco-hml-nest` aparecem como "will no longer be managed by Terraform", não como destruídos.

### 7. Apply (troca a API de produção)

```bash
terraform -chdir=infra/envs/hml apply corte.tfplan
```

O ECS sobe as tarefas novas da API, espera o ALB aprovar `/health/ready` e só então drena as do
Python. O circuit breaker reverte sozinho se as novas não estabilizarem.

### 8. Verificar

```bash
TF="terraform -chdir=infra/envs/hml"
ALB=$($TF output -raw alb_dns_name)
aws ecs wait services-stable --cluster $CLUSTER --services \
  $($TF output -raw api_service_name) $($TF output -raw worker_service_name) \
  $($TF output -raw similaridade_service_name) $($TF output -raw processamento_service_name)

curl -fsS "http://$ALB/health"          # {"status":"ok"} (use https:// e o domínio, se houver certificado)
curl -fsS "http://$ALB/health/ready"    # {"status":"ok","database":"ok"}
```

Em seguida:

1. Target group `traco-hml-api`: duas tarefas `healthy`, nas duas zonas
   (`aws elbv2 describe-target-health --target-group-arn <arn>`).
2. Logs: `/ecs/traco-hml` (prefixos `api`, `worker`, `meili`), `/ecs/traco-hml-similaridade` e
   `/ecs/traco-hml-processamento`. Se o worker registrar
   "Worker NestJS desligado", `WORKER_NEST_ATIVO` não chegou à tarefa.
3. Indexador: espere até 5 minutos e confira que há tarefa `traco-hml-indexador` parada com exit
   code 0 (`aws ecs list-tasks --cluster $CLUSTER --desired-status STOPPED --family traco-hml-indexador`).
   Para refazer todos os índices:

   ```bash
   REDE_IDX=$($TF output -raw indexador_network_config)
   OV='{"containerOverrides":[{"name":"indexador","command":["--uma-vez","--reindexar"]}]}'
   rodar traco-hml-indexador "$REDE_IDX" "$OV"
   ```

4. Login, uma busca, um anexo e um pedido do Planejar pelo front. Planejar falha explicitamente se
   a similaridade estiver fora; anexos grandes e áudio dependem do processamento.
5. Dimensione o RDS: `db_pool_max` (5) × tarefas da API (2), mais os pools do worker, contra
   `max_connections` da instância.

## Rollback

- **Imagem do NestJS (a causa mais comum).** Volte a tag no `terraform.tfvars` ao SHA anterior
  (`api_image_tag`, e as outras se for o caso) e rode `terraform apply`. O circuit breaker do ECS
  já reverte sozinho um deploy que não estabiliza.
- **Emergência, sem esperar o Terraform.** Aponte o serviço para a revisão anterior da task
  definition e depois alinhe o Terraform. As task definitions têm `skip_destroy = true`: o apply
  registra uma revisão nova e deixa a anterior ativa (revisões antigas acumulam; desative à mão com
  `aws ecs deregister-task-definition` quando não servirem mais):

  ```bash
  aws ecs update-service --cluster $CLUSTER --service traco-hml-api \
    --task-definition traco-hml-api:<revisão anterior>
  ```

- **Voltar ao backend Python.** O Terraform deste PR não descreve mais o Python. Só se reverte
  revertendo os dois PRs do corte (código e infra) e aplicando de novo; a imagem Python continua
  no ECR `traco-hml-backend`. Antes disso, confirme que o banco segue compatível com o Alembic: as
  migrações do Prisma novas (`1_...` em diante) não têm volta automática.
- **Serviço interno com problema.** Volte `similaridade_image_tag` ou `processamento_image_tag`.
  Para tirar a similaridade do ar sem mexer no Terraform (o mínimo de `similaridade_desired_count`
  é 1), use `aws ecs update-service --cluster traco-hml --service traco-hml-similaridade
  --desired-count 0`: o Planejar responde indisponibilidade e o resto segue. O próximo `apply`
  volta o serviço a 1.
- **Pausar só o indexador.** `indexador_agendamento_ativo = false` e `apply`.

## Teste de falhas (checklist)

- Parar uma tarefa por vez (`aws ecs stop-task`) na API: o serviço continua respondendo e o ECS
  repõe a tarefa. Na similaridade e no processamento (uma tarefa cada) a função fica fora até o ECS
  repor a tarefa, como numa interrupção do Spot.
- Parar o worker: as mensagens ficam na fila SQS e voltam a ser consumidas quando a tarefa volta.
- Rodar o indexador duas vezes ao mesmo tempo: o segundo sai com 0 sem indexar (trava).

## Depois do corte

- Esvazie e remova à mão os repositórios `traco-hml-backend` e `traco-hml-nest` quando não precisar mais das imagens.
- A tabela `alembic_version` fica sem uso no banco. Remova-a só depois de a produção rodar estável no Prisma.
- Os deploys seguintes usam `scripts/deploy-backend.sh`: publica as imagens, roda `terraform apply` com as tags, executa a tarefa `migrate` (`prisma migrate deploy`) e espera os serviços estabilizarem. Normalmente quem o roda é o workflow da seção seguinte. O corte em si segue os passos acima, não o script.

## Papel próprio do indexador (`traco_indexador`, uma vez por ambiente)

O indexador deixa de usar o usuário mestre do RDS. A migração `2_papel_indexador` cria o papel
`traco_indexador` (sem superuser, sem `BYPASSRLS`, sem `CREATEDB`/`CREATEROLE`), dá `SELECT` nas
tabelas que vão para os índices, `UPDATE` só nos marcadores (`indexado_em`, `documento.texto_indexado`)
e acesso à fila `item_busca_pendente`, e políticas de RLS próprias para ele ler todas as empresas.
O Terraform cria o segredo `traco-hml/db-indexador-password`, passa a senha à tarefa `migrate`
(`DB_INDEXADOR_PASSWORD`) e troca o usuário da tarefa do indexador.

O deploy automático recusa essa mudança (o plano mexe em segredo e IAM), mas publica as imagens
antes de recusar. Depois do run recusado, com as `*_image_tag` do commit publicado no
`terraform.tfvars`, você roda nesta ordem:

```bash
cd infra/envs/hml
CLUSTER=traco-hml
# 1. Segredo, permissões das execution roles e a tarefa migrate que conhece a senha nova.
terraform plan -target=module.secrets -target=module.ecs.aws_iam_role_policy.execution_secrets \
  -target=module.ecs.aws_ecs_task_definition.migrate -out=indexador-1.tfplan
terraform apply indexador-1.tfplan

# 2. Migração: cria o papel e define a senha (função `rodar` da seção 5).
rodar traco-hml-migrate "$(terraform output -raw migrate_network_config)"
aws logs tail /ecs/traco-hml --log-stream-name-prefix migrate --since 15m

# 3. O resto: a tarefa do indexador passa a usar traco_indexador.
terraform plan -out=indexador-2.tfplan
terraform apply indexador-2.tfplan

# 4. Uma execução do indexador com o papel novo.
rodar traco-hml-indexador "$(terraform output -raw indexador_network_config)"

# 5. Limpa a chave antiga que o indexador velho pode ter gravado entre os passos 2 e 3
#    (como usuário mestre, por exemplo pelo bastion ou pela tarefa migrate em modo shell).
#    UPDATE documento SET metadados = metadados - 'texto_indexado' WHERE metadados ? 'texto_indexado';
```

O que conferir:

- Plano 1: `random_password.db_indexador`, o segredo e a versão novos; `execution_secrets` de
  `indexador` e `migrate` atualizadas no lugar; `aws_ecs_task_definition.migrate` substituída.
- Log da migração: `Applying migration 2_papel_indexador` e `Senha do papel traco_indexador definida.`
- Plano 2: `aws_ecs_task_definition.indexador` substituída (`DB_USER=traco_indexador`, segredo
  novo) e `skip_destroy` mudando no lugar nas outras task definitions, sem recriação nem mudança
  de container. Nenhum serviço ECS recriado. Nesta primeira vez a revisão anterior do indexador e a
  da `migrate` são desativadas, porque o state delas ainda não tinha `skip_destroy`.
- Passo 4: exit code 0. Nos logs (prefixo `indexador`), `Ciclo concluído` ou `Índices em dia`.

Se o passo 2 falhar, pare: o indexador segue com o usuário mestre até o passo 3. Entre o passo 2
e o 3 o indexador antigo reindexa os textos uma vez, porque o marcador saiu de `metadados` para a
coluna `texto_indexado`; os IDs são determinísticos e nada duplica. Se o passo 4
falhar com erro de autenticação, a senha do segredo não chegou ao papel: rode o passo 2 de novo.
Para voltar ao usuário mestre, reverta este PR e aplique; o papel e as políticas podem ficar no
banco sem efeito.

## Custos

Todas as tarefas rodam em ARM64 (Graviton, `cpu_architecture` no módulo `ecs`). `worker`,
`similaridade`, `processamento` e o indexador agendado rodam em FARGATE_SPOT; a API, o
Meilisearch e a migração ficam em FARGATE sob demanda. Com `*_desired_count` maior que 1, a
primeira tarefa do serviço fica em FARGATE (`base = 1`) e as demais em FARGATE_SPOT.

Estimativa mensal em `us-east-1`, 730 h, preços de lista do Fargate (x86: US$ 0,04048 por vCPU-h e
US$ 0,004445 por GB-h; ARM: US$ 0,03238 e US$ 0,00356). O Spot varia por hora; a conta usa 30% do
preço sob demanda. O indexador supõe execuções de cerca de 1 minuto (o mínimo cobrado) a cada
5 minutos. Fora da conta: ALB, RDS, EFS, IPv4 público (US$ 0,005 por hora por tarefa) e Transcribe
(cerca de US$ 0,024 por minuto de áudio).

| Serviço | Tarefas e tamanho | Antes (x86, FARGATE) | Depois |
| --- | --- | --- | --- |
| `api` | 2 × 0,5 vCPU, 1 GB | US$ 36 | US$ 29 (ARM, FARGATE) |
| `worker` | 1 × 0,5 vCPU, 1 GB | US$ 18 | US$ 4 (ARM, Spot) |
| `similaridade` | 2 → 1 × 0,5 vCPU, 1 GB | US$ 36 | US$ 4 (ARM, Spot) |
| `processamento` | 1 × 1 vCPU, 2 GB | US$ 36 | US$ 9 (ARM, Spot) |
| `meili` | 1 × 0,5 vCPU, 1 GB | US$ 18 | US$ 14 (ARM, FARGATE) |
| `indexador` | 0,25 vCPU, 0,5 GB, ~144 h | US$ 2 | US$ 0,50 (ARM, Spot) |
| Total | | cerca de US$ 146 | cerca de US$ 61 |

### Riscos do Spot

- **Interrupção.** O Fargate avisa 2 minutos antes e manda SIGTERM; o SIGKILL vem depois do
  `stopTimeout` do contêiner. O ECS repõe a tarefa, também em Spot.
- **Falta de capacidade Spot.** A tarefa fica pendente; o ECS não cai sozinho para FARGATE. Se
  demorar, volte o serviço para FARGATE (abaixo).
- **Worker.** No SIGTERM ele para de buscar, termina a mensagem atual e sai (`worker_stop_timeout`
  = 120 s, o máximo do Fargate). A mensagem só é apagada depois de processada: a que não terminar
  volta à fila quando vence o visibility timeout (300 s). Cada interrupção conta no
  `maxReceiveCount` (3); depois disso a mensagem vai para a DLQ e precisa ser reenviada à mão.
- **Similaridade e processamento.** Com uma tarefa cada, a interrupção deixa o Planejar (ranking)
  ou a leitura de anexos fora até a reposição (1 a 2 minutos). Uma leitura em andamento recebe
  erro. Para manter uma tarefa sempre em FARGATE, use `similaridade_desired_count = 2`.
- **Indexador.** A execução interrompida não é refeita pelo agendamento (`maximum_retry_attempts
  = 0`); o próximo disparo processa o que ficou pendente.

### ARM64

As imagens têm de ser `linux/arm64`. `scripts/publicar-imagens-nest.sh` constrói com
`--platform linux/arm64` (variável `PLATAFORMA`); fora de uma máquina arm64 o Docker precisa de
QEMU (`docker run --privileged --rm tonistiigi/binfmt --install arm64`). O workflow de deploy e os
jobs de imagem do CI rodam em `ubuntu-24.04-arm`, sem emulação. Uma tag que já existe no ECR não é
reconstruída: uma tag publicada em x86 antes desta mudança continua x86. Antes do apply, confira
as cinco imagens próprias da tag (`api`, `indexador`, `similaridade`, `processamento`, `migrate`);
se alguma não tiver arm64, publique um commit novo (tag nova) em vez de reaproveitar a antiga:

```bash
for r in api indexador similaridade processamento migrate; do
  docker buildx imagetools inspect <conta>.dkr.ecr.us-east-1.amazonaws.com/traco-hml-$r:<tag> | grep -q arm64 \
    && echo "$r: arm64" || echo "$r: SEM arm64"
done
```

O Meilisearch usa a cópia da imagem oficial no ECR (`traco-hml-meilisearch:<meili_version>`).
Confira se ela tem arm64 antes do apply:

```bash
docker buildx imagetools inspect <conta>.dkr.ecr.us-east-1.amazonaws.com/traco-hml-meilisearch:<versão> | grep arm64
```

Se não tiver, copie de novo a imagem multiarquitetura. As tags do ECR são imutáveis: apague a tag
e copie logo em seguida (a tarefa em execução não é afetada; uma reposição nesse intervalo falha).

```bash
aws ecr batch-delete-image --repository-name traco-hml-meilisearch --image-ids imageTag=<versão>
docker buildx imagetools create -t <conta>.dkr.ecr.us-east-1.amazonaws.com/traco-hml-meilisearch:<versão> getmeili/meilisearch:<versão>
```

### Aplicação (manual)

O plano cria `aws_ecs_cluster_capacity_providers` e altera o agendamento do indexador, então o
deploy automático o recusa (aceita só task definitions e update de serviço). Trocar `launch_type`
por `capacity_provider_strategy` é update no lugar no provider AWS 6.x: `launch_type` é
`Computed` e sair da configuração não gera diff, e `capacity_provider_strategy` não força
recriação, mas exige `force_new_deployment = true` (cada apply que mexe no serviço faz um deploy
novo).

1. Imagens arm64 no ECR (`./scripts/publicar-imagens-nest.sh`), as cinco próprias e o
   Meilisearch conferidos (acima).
   Task definition ARM64 com imagem x86 não sobe (`exec format error`).
2. Provedores do cluster, sem tocar nos serviços:

   ```bash
   terraform -chdir=infra/envs/hml apply -target=module.ecs.aws_ecs_cluster_capacity_providers.this
   ```

3. Plano completo com as tags novas. Esperado: `~ update in-place` em `worker`, `similaridade`,
   `processamento` e no agendamento `indexador`; `~ update` também em `api` e `meili`, que ganham
   task definition nova; revisões novas de todas as task definitions.
   Se algum `aws_ecs_service` aparecer como `-/+` (recriação), pare: recriar derruba as tarefas e o
   registro na Cloud Map do serviço.
4. `./scripts/deploy-backend.sh` local (apply com confirmação, migração e espera dos serviços).
   A busca fica fora por 1 a 2 minutos: o `meili` tem `deployment_minimum_healthy_percent = 0` e
   `maximum_percent = 100`, então a tarefa antiga para antes de a nova subir. Se a imagem do
   Meilisearch no ECR não tiver arm64, a busca fica fora até o circuit breaker voltar a revisão
   anterior. Faça este passo fora do horário de uso.
   Se o ECS recusar a troca no lugar de um serviço, volte só esse serviço para `launch_type` e
   abra um item para recriá-lo em janela de manutenção.

### Como voltar

- **Spot → FARGATE**: no serviço, troque os dois blocos `capacity_provider_strategy` por um só
  `capacity_provider = "FARGATE"`, `weight = 1` (no agendamento do indexador, o mesmo dentro de
  `ecs_parameters`) e aplique. Voltar a `launch_type = "FARGATE"` força recriação do serviço:
  prefira a estratégia com FARGATE.
- **ARM64 → x86**: `cpu_architecture = "X86_64"` no módulo `ecs` e imagens x86
  (`PLATAFORMA=linux/amd64 ./scripts/publicar-imagens-nest.sh`, num commit novo para a tag não
  existir no ECR; no workflow de deploy, `runs-on: ubuntu-latest` e `PLATAFORMA` no passo
  Deploy). Publique as imagens antes do apply. Em emergência, aponte o serviço para a
  revisão anterior da task definition (seção "Rollback"): as revisões x86 continuam registradas.

## Deploy pelo GitHub Actions

`.github/workflows/deploy-backend.yml` só roda com a variável do repositório `ECS_ATIVO=true`
(Settings → Secrets and variables → Actions → Variables); sem ela, os jobs ficam "skipped". Ligada,
roda a cada push na `main` (e por "Run workflow"). Ele
espera o check `CI ok` do mesmo commit, para no environment `producao` até um revisor aprovar e
então roda `scripts/deploy-backend.sh` com `CI=true`: init do state, publicação das imagens,
`terraform plan` (resumo na página do run), apply do plano salvo, tarefa `migrate` e espera dos
serviços. Falha em qualquer passo falha o job. Dois deploys nunca rodam ao mesmo tempo; um novo
espera o anterior terminar.

O apply automático só troca task definitions e serviços ECS (a mudança de um deploy de imagem).
Se o plano mexer em qualquer outro recurso (rede, IAM, RDS, S3, fila, segredo, agendamento) ou
recriar um serviço, o script para antes do apply e lista os recursos. Aplique essa mudança à mão
com `terraform plan`/`apply` em `infra/envs/hml` e depois rode o deploy de novo ("Re-run jobs").
A role do CI nem tem permissão para essas mudanças: criar ou alterar role IAM pelo CI daria a ele
poder de administrador da conta.

### Uma vez, passo 1 (antes do bootstrap): environment `producao` no GitHub

A role do CI confia em qualquer job que use o environment `producao` deste repositório; a trust
policy não vê a branch. Quem segura o deploy na `main` e exige aprovação é a configuração do
environment. **Crie o environment com as regras abaixo antes do `apply` do bootstrap.** Na ordem
inversa, a role passa a existir enquanto `producao` ainda não existe, e o GitHub cria o environment
sem regra nenhuma no primeiro job que o citar: qualquer pessoa com push pode então rodar, de outra
branch e sem aprovação, um workflow com `environment: producao`, assumir a role e publicar imagem,
atualizar serviço e ler os segredos `traco-hml/*`.

Em Settings → Environments → New environment `producao`:

- **Required reviewers:** quem aprova cada deploy. Marque "Prevent self-review" se quiser.
- **Deployment branches and tags:** "Selected branches and tags", só a branch `main`.

Pela CLI (`<ID>` de cada revisor: `gh api users/<login> --jq .id`):

```bash
gh api -X PUT repos/RafaelProfMgz/traco-time/environments/producao --input - <<'JSON'
{"reviewers":[{"type":"User","id":<ID>}],"prevent_self_review":false,
 "deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
gh api -X POST repos/RafaelProfMgz/traco-time/environments/producao/deployment-branch-policies \
  -f name=main -f type=branch
```

Confira antes de seguir: `gh api repos/RafaelProfMgz/traco-time/environments/producao` mostra a
regra `required_reviewers` e `deployment_branch_policy.custom_branch_policies: true`, e
`.../environments/producao/deployment-branch-policies` lista só `main`.

### Uma vez, passo 2: role OIDC (bootstrap)

O `infra/bootstrap` cria a role `traco-hml-github-deploy`, que só o environment `producao` de
`RafaelProfMgz/traco-time` assume, sem chave de acesso. O repositório usa o subject imutável do
GitHub, e o `sub` esperado é `repo:RafaelProfMgz@154349177/traco-time@1475095887:environment:producao`
(prefixo em `gh api repos/RafaelProfMgz/traco-time/actions/oidc/customization/sub`, campo
`sub_claim_prefix`; variável `sub_prefixo` do módulo). Rode com o mesmo state local do bootstrap
que criou o bucket (sem ele, importe o bucket antes: `terraform import aws_s3_bucket.state <bucket>`
e o mesmo para versionamento, criptografia e bloqueio público):

```bash
cd infra/bootstrap
aws iam list-open-id-connect-providers   # já existe token.actions.githubusercontent.com?
terraform init
terraform apply -var state_bucket_name=traco-tfstate-<id-da-conta> \
  [-var github_oidc_provider_arn=<ARN do provider, se já existir>]
terraform output -raw github_deploy_role_arn
```

O plano mostra o provider OIDC (se não passou o ARN), a role e a política `deploy-backend`. Quem
aplica precisa de `iam:CreateOpenIDConnectProvider`, `iam:CreateRole` e `iam:PutRolePolicy`.

### Uma vez, passo 3: variáveis e segredo do environment

- **Variables:** `AWS_DEPLOY_ROLE_ARN` (a saída acima), `AWS_REGION` (`us-east-1`),
  `TF_STATE_BUCKET` (o bucket do `backend.hcl`) e, se a chave não for `hml/terraform.tfstate`,
  `TF_STATE_KEY`.
- **Secrets:** `HML_TFVARS`, com o conteúdo do `infra/envs/hml/terraform.tfvars`. As linhas
  `*_image_tag` podem ficar; o script passa a tag do commit por cima. É segredo e não variável
  porque os logs de um repositório público são públicos e o GitHub mascara segredo no log.

```bash
gh variable set AWS_DEPLOY_ROLE_ARN --env producao --body "$(terraform -chdir=infra/bootstrap output -raw github_deploy_role_arn)"
gh variable set AWS_REGION --env producao --body us-east-1
gh variable set TF_STATE_BUCKET --env producao --body traco-tfstate-<id-da-conta>
gh secret set HML_TFVARS --env producao < infra/envs/hml/terraform.tfvars
```

Mudou o `terraform.tfvars` local? Atualize o segredo também, senão o próximo deploy desfaz a mudança.

O log do run mostra só o resumo do `terraform plan`; a saída completa fica em
`$RUNNER_TEMP/terraform-plan.txt` e some com o runner. Para ver o diff inteiro, rode o `plan` à mão.

### Opcional: branch também na trust policy

Para a AWS recusar o token fora da `main` mesmo se a regra do environment for afrouxada, inclua o
claim `ref` no `sub` do repositório. Isso muda o token de todos os workflows do repositório e é
decisão de quem administra o repositório:

```bash
gh api -X PUT repos/RafaelProfMgz/traco-time/actions/oidc/customization/sub --input - <<'JSON'
{"use_default":false,"include_claim_keys":["repo","context","ref"]}
JSON
```

Rode um job de teste no environment, confira o `sub` emitido (por exemplo com
`actions/github-script` e `core.getIDToken()`, decodificando só o payload) e, se terminar em
`:environment:producao:ref:refs/heads/main`, aplique o bootstrap com
`-var 'github_sub_sufixo=:ref:refs/heads/main'`. Se o prefixo emitido não for o do subject imutável,
ajuste também `sub_prefixo` no módulo. Para desfazer: `{"use_default":true}` no mesmo endpoint e
`github_sub_sufixo` vazio.

### Reverter

- **Versão anterior:** abra o run do deploy da versão boa em Actions e use "Re-run all jobs". Ele
  usa o commit daquele run: as imagens já estão no ECR e só a tag volta. A migração do banco não
  volta; a imagem anterior tem de aceitar o schema novo.
- **Emergência:** `aws ecs update-service ... --task-definition traco-hml-api:<revisão anterior>`
  (seção Rollback acima); o próximo deploy alinha o Terraform.
- **Pausar o deploy automático:** `gh workflow disable deploy-backend.yml` (volta com `enable`), ou
  recuse a aprovação no environment.
- **Remover o acesso do CI:** `terraform -chdir=infra/bootstrap destroy -target=module.github_oidc`
  e apague o environment `producao`.
