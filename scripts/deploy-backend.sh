#!/usr/bin/env bash
# Publica uma versão do backend na AWS: build → push no ECR → terraform apply → migração → espera.
# Uso: AWS_PROFILE=traco-hml ./scripts/deploy-backend.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF_DIR="$ROOT/infra/envs/hml"
tf() { terraform -chdir="$TF_DIR" "$@"; }

if [[ -n "$(git -C "$ROOT" status --porcelain backend)" ]]; then
  echo "Há mudanças não commitadas em backend/. Faça commit antes do deploy." >&2
  exit 1
fi

TAG="$(git -C "$ROOT" rev-parse --short HEAD)"
ECR_URL="$(tf output -raw ecr_url)"
REPO_NAME="${ECR_URL#*/}"
REGISTRY="${ECR_URL%%/*}"

echo "==> Imagem $ECR_URL:$TAG"
if aws ecr describe-images --repository-name "$REPO_NAME" --image-ids imageTag="$TAG" >/dev/null 2>&1; then
  echo "    já existe no ECR, pulando build"
else
  aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"
  docker build --platform linux/amd64 -t "$ECR_URL:$TAG" "$ROOT/backend"
  docker push "$ECR_URL:$TAG"
fi

echo "==> terraform apply (image_tag=$TAG)"
tf apply -var "image_tag=$TAG"

CLUSTER="$(tf output -raw cluster_name)"

echo "==> Migração"
TASK_ARN="$(aws ecs run-task \
  --cluster "$CLUSTER" \
  --task-definition "$(tf output -raw migrate_task_definition)" \
  --launch-type FARGATE \
  --network-configuration "$(tf output -raw migrate_network_config)" \
  --query 'tasks[0].taskArn' --output text)"
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK_ARN"
EXIT_CODE="$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" \
  --query 'tasks[0].containers[0].exitCode' --output text)"
if [[ "$EXIT_CODE" != "0" ]]; then
  echo "Migração falhou (exit $EXIT_CODE). Veja os logs em /ecs/$CLUSTER (prefixo migrate)." >&2
  exit 1
fi

echo "==> Aguardando serviços estabilizarem"
aws ecs wait services-stable --cluster "$CLUSTER" \
  --services "$(tf output -raw api_service_name)" "$(tf output -raw worker_service_name)"

echo "==> OK: http://$(tf output -raw alb_dns_name)/health"
