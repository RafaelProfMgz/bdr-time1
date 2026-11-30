# Runbook do corte: NestJS substitui o backend Python na AWS (homologação)

Não há convivência. O backend Python deixa de existir e o NestJS sobe no lugar dele, no mesmo
serviço ECS, atrás do mesmo target group e do mesmo endereço público (porta 8000). Este runbook
só vale junto com o PR do corte do código: aplicar o Terraform sem as imagens novas no ECR não
funciona, e publicar as imagens sem o Terraform não troca nada.

**Tudo aqui é executado pelo usuário.** Nenhum agente roda `terraform apply`, `aws` que altere
algo, nem a migração. Nada neste repositório dispara a tarefa `migrate` sozinho.

## O que o apply faz

| Recurso | Mudança |
| --- | --- |
| Serviço ECS `traco-hml-api` | Mesmo serviço, mesmo target group `traco-hml-api` e mesmo ALB. Passa a rodar a imagem do NestJS (porta 8000, 2 tarefas). O ALB sonda `/health/ready` (o target group muda de `/health` para `/health/ready`). O contêiner usa `/health`. `stopTimeout` 60 s, deploy rolante com circuit breaker |
| Serviço ECS `traco-hml-worker` | Mesmo serviço. Roda `node dist/src/worker/main.js` com `WORKER_NEST_ATIVO=true`, 1 tarefa, imagem da API |
| Agendamento `traco-hml-indexador` (EventBridge Scheduler) | Roda a tarefa `traco-hml-indexador` com `--uma-vez` a cada 5 minutos (`indexador_intervalo_minutos`). A trava `pg_try_advisory_lock` do indexador impede duas execuções ao mesmo tempo: quem não obtém a trava sai com 0. O serviço contínuo do indexador Python é removido |
| Serviço ECS `traco-hml-similaridade` | 2 tarefas, sem ALB, `http://similaridade.<namespace>:8001` (Cloud Map). Já existia no módulo `nest` e muda de endereço no Terraform com `moved`, sem recriar |
| Serviço ECS `traco-hml-processamento` | 1 tarefa de 2 vCPU e 4 GB, sem ALB, `http://processamento.<namespace>:8002` (Cloud Map). PDF, planilhas e transcrição (faster-whisper em CPU) |
| Tarefa ECS `traco-hml-migrate` | Imagem do Prisma. Só a definição existe; quem a executa é você |
| Security groups | `ecs` vira o SG dedicado da API (mesmo nome na AWS, saída restrita a 443 e às portas internas da VPC). Novos: `worker`, `indexador`, `migrate`, `processamento`. `similaridade` e `processamento` aceitam entrada só da API e do worker. O RDS aceita 5432 da API, do worker, do indexador e da migração. O Meilisearch aceita 7700 da API e do indexador |
| IAM | Uma execution role por serviço, cada uma lendo só os segredos que o contêiner recebe. Task roles: API (S3, SQS envio, Bedrock `InvokeModel` só no perfil `us.amazon.nova-2-lite-v1:0`), worker (S3, SQS consumo), Meilisearch (EFS). Indexador, migração, similaridade e processamento não têm task role. Similaridade e processamento não leem segredo nenhum |
| ECR | `traco-hml-api`, `-indexador`, `-similaridade`, `-processamento`, `-migrate`, tags imutáveis por SHA. O worker usa a imagem da API. `traco-hml-backend` (Python) e `traco-hml-nest` saem do Terraform sem ser apagados |
| Removidos | Módulo `nest` e o modo de convivência (peso de tráfego, regra por cabeçalho, target group paralelo), serviço do indexador Python, tarefa `meili-init` (era Python), roles `*-ecs-execution`, `*-nest-*` e `*-meili-init-task` |

Custo: o item novo relevante é o `processamento` (2 vCPU e 4 GB, 24 h por dia), na ordem de
US$ 70 por mês em Fargate x86 em `us-east-1`. Ajuste com `processamento_cpu` e
`processamento_memory` no módulo se a transcrição não precisar disso. O agendamento do indexador
substitui um serviço sempre ligado por tarefas curtas.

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

Na raiz do repositório:

```bash
cd "$(git rev-parse --show-toplevel)"
TAG=$(git rev-parse --short HEAD)
REPOS=$(terraform -chdir=infra/envs/hml output -json ecr_repositorios)
REGISTRY=$(echo "$REPOS" | jq -r '.api' | cut -d/ -f1)
aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"

publicar() { # nome, contexto, [-f dockerfile]
  local url; url=$(echo "$REPOS" | jq -r ".$1")
  if aws ecr describe-images --repository-name "${url#*/}" --image-ids imageTag="$TAG" >/dev/null 2>&1; then
    echo "$1:$TAG já existe, pulando"; return
  fi
  docker build --platform linux/amd64 "${@:3}" -t "$url:$TAG" "$2"
  docker push "$url:$TAG"
}

publicar api           backend
publicar migrate       backend -f backend/prisma/Dockerfile
publicar indexador     indexador
publicar similaridade  workers/similaridade
publicar processamento workers/processamento
echo "$TAG"
```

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
definida.`. Se o 5a falhar porque a base já consta como aplicada, siga para o 5b. Falha em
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
  definition e depois alinhe o Terraform:

  ```bash
  aws ecs update-service --cluster $CLUSTER --service traco-hml-api \
    --task-definition traco-hml-api:<revisão anterior>
  ```

- **Voltar ao backend Python.** O Terraform deste PR não descreve mais o Python. Só se reverte
  revertendo os dois PRs do corte (código e infra) e aplicando de novo; a imagem Python continua
  no ECR `traco-hml-backend`. Antes disso, confirme que o banco segue compatível com o Alembic: as
  migrações do Prisma novas (`1_...` em diante) não têm volta automática.
- **Serviço interno com problema.** Volte `similaridade_image_tag` ou `processamento_image_tag`.
  Com `similaridade_desired_count = 0` temporário o Planejar responde indisponibilidade e o resto
  segue; restaure o valor 2.
- **Pausar só o indexador.** `indexador_agendamento_ativo = false` e `apply`.

## Teste de falhas (checklist)

- Parar uma tarefa por vez (`aws ecs stop-task`) na API, na similaridade e no processamento: o
  serviço continua respondendo e o ECS repõe a tarefa.
- Parar o worker: as mensagens ficam na fila SQS e voltam a ser consumidas quando a tarefa volta.
- Rodar o indexador duas vezes ao mesmo tempo: o segundo sai com 0 sem indexar (trava).

## Depois do corte

- Esvazie e remova à mão os repositórios `traco-hml-backend` e `traco-hml-nest` quando não precisar mais das imagens.
- A tabela `alembic_version` fica sem uso no banco. Remova-a só depois de a produção rodar estável no Prisma.
- Os scripts `scripts/deploy-backend.sh` e `scripts/publicar-imagens-nest.sh` assumem o desenho anterior (uma imagem, `image_tag`, `meili-init`) e não servem para este corte.
