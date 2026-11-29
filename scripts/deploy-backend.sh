#!/usr/bin/env bash
# Publica uma versão do backend na AWS:
#   build → push no ECR → espelho do Meilisearch → terraform apply → migração → meili-init → espera.
# Uso: AWS_PROFILE=hackalucas1 ./scripts/deploy-backend.sh
# Na primeira vez, cria antes só os repositórios do ECR (as tarefas precisam da imagem).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF_DIR="$ROOT/infra/envs/hml"
tf() { terraform -chdir="$TF_DIR" "$@"; }

if [[ -n "$(git -C "$ROOT" status --porcelain backend)" ]]; then
  echo "Há mudanças não commitadas em backend/. Faça commit antes do deploy." >&2
  exit 1
fi

# Com o state vazio, "terraform output -raw" sai com código 0 e saída vazia: testar o valor.
if [[ -z "$(tf output -raw ecr_url 2>/dev/null)" || -z "$(tf output -raw ecr_meili_url 2>/dev/null)" ]]; then
  echo "==> Primeira vez: criando os repositórios do ECR"
  tf apply -target=module.ecr -target=module.ecr_meili
fi

TAG="$(git -C "$ROOT" rev-parse --short HEAD)"
ECR_URL="$(tf output -raw ecr_url)"
REGISTRY="${ECR_URL%%/*}"

existe_no_ecr() { aws ecr describe-images --repository-name "${1#*/}" --image-ids imageTag="$2" >/dev/null 2>&1; }
aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"

echo "==> Imagem $ECR_URL:$TAG"
if existe_no_ecr "$ECR_URL" "$TAG"; then
  echo "    já existe no ECR, pulando build"
else
  docker build --platform linux/amd64 -t "$ECR_URL:$TAG" "$ROOT/backend"
  docker push "$ECR_URL:$TAG"
fi

MEILI_URL="$(tf output -raw ecr_meili_url)"
MEILI_VERSION="$(tf output -raw meili_version 2>/dev/null || echo v1.58.0)"
echo "==> Meilisearch $MEILI_URL:$MEILI_VERSION"
if existe_no_ecr "$MEILI_URL" "$MEILI_VERSION"; then
  echo "    já espelhado"
else
  docker pull --platform linux/amd64 "getmeili/meilisearch:$MEILI_VERSION"
  docker tag "getmeili/meilisearch:$MEILI_VERSION" "$MEILI_URL:$MEILI_VERSION"
  docker push "$MEILI_URL:$MEILI_VERSION"
fi

echo "==> terraform apply (image_tag=$TAG)"
tf apply -var "image_tag=$TAG"

CLUSTER="$(tf output -raw cluster_name)"
NETWORK="$(tf output -raw migrate_network_config)"

rodar_tarefa() { # nome, task definition
  local arn code
  arn="$(aws ecs run-task --cluster "$CLUSTER" --task-definition "$2" --launch-type FARGATE \
    --network-configuration "$NETWORK" --query 'tasks[0].taskArn' --output text)"
  aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$arn"
  code="$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$arn" \
    --query 'tasks[0].containers[0].exitCode' --output text)"
  if [[ "$code" != "0" ]]; then
    echo "$1 falhou (exit $code). Veja os logs em /ecs/$CLUSTER (prefixo $1)." >&2
    exit 1
  fi
}

echo "==> Migração"
rodar_tarefa migrate "$(tf output -raw migrate_task_definition)"

echo "==> Aguardando o Meilisearch"
aws ecs wait services-stable --cluster "$CLUSTER" --services "$(tf output -raw meili_service_name)"

echo "==> meili-init (índices e chaves restritas)"
rodar_tarefa meili-init "$(tf output -raw meili_init_task_definition)"

# As chaves são lidas do Secrets Manager quando a tarefa inicia.
echo "==> Reiniciando API e indexador com as chaves atuais"
for svc in "$(tf output -raw api_service_name)" "$(tf output -raw indexador_service_name)"; do
  aws ecs update-service --cluster "$CLUSTER" --service "$svc" --force-new-deployment >/dev/null
done

echo "==> Aguardando serviços estabilizarem"
aws ecs wait services-stable --cluster "$CLUSTER" --services \
  "$(tf output -raw api_service_name)" \
  "$(tf output -raw worker_service_name)" \
  "$(tf output -raw indexador_service_name)"

echo "==> OK: http://$(tf output -raw alb_dns_name)/health"
