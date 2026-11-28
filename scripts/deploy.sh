#!/usr/bin/env bash
# Publica frontend e backend de homologação no ECS Fargate.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF_DIR="$ROOT/infra/envs/hml"
tf() { terraform -chdir="$TF_DIR" "$@"; }
aws_regional() { aws --region "$REGION" "$@"; }

case "${1:-}" in
  '') BACKEND_ONLY=false ;;
  --backend-only) BACKEND_ONLY=true ;;
  *) echo "Uso: $0 [--backend-only]" >&2; exit 2 ;;
esac

export AWS_PAGER=""
if ! command -v jq curl >/dev/null; then
  echo "Instale jq e curl para executar o deploy." >&2
  exit 1
fi
aws sts get-caller-identity --query '{Conta:Account,Identidade:Arn}' --output table
docker info --format '{{.ServerVersion}}' >/dev/null
tf init -input=false -backend-config=backend.hcl

TAG="${DEPLOY_TAG:-$(git -C "$ROOT" rev-parse --short HEAD)-$(date -u +%Y%m%d%H%M%S)-$RANDOM}"
if [[ ! "$TAG" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$ || "$TAG" == bootstrap ]]; then
  echo "DEPLOY_TAG inválida: $TAG" >&2
  exit 2
fi
echo "==> Versão: $TAG"

if $BACKEND_ONLY; then
  FRONTEND_TAG="$(tf output -json | jq -r '.frontend_image_tag.value // ""')"
else
  FRONTEND_TAG="$TAG"
fi
RELEASE=(-var "image_tag=$TAG" -var "frontend_image_tag=$FRONTEND_TAG")

tf apply "${RELEASE[@]}" -target=module.ecr -target=module.ecr_frontend
BACKEND_REPO="$(tf output -raw ecr_url)"
REGISTRY="${BACKEND_REPO%%/*}"
REGION="${REGISTRY#*.dkr.ecr.}"
REGION="${REGION%%.*}"

aws_regional ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"

publish() {
  local repository="$1" context="$2" result
  if result="$(aws_regional ecr describe-images --repository-name "${repository#*/}" \
    --image-ids "imageTag=$TAG" 2>&1)"; then
    echo "==> Imagem já publicada: $repository:$TAG"
    return
  fi
  if [[ "$result" != *ImageNotFoundException* ]]; then
    echo "$result" >&2
    return 1
  fi

  docker build --platform linux/amd64 -t "$repository:$TAG" "$context"
  docker push "$repository:$TAG"
}

publish "$BACKEND_REPO" "$ROOT/backend"
if ! $BACKEND_ONLY; then
  publish "$(tf output -raw frontend_ecr_url)" "$ROOT/frontend"
fi

echo "==> Preparando tarefa de migração"
tf apply "${RELEASE[@]}" -target=module.network \
  -target=module.ecs.aws_ecs_cluster.this -target=module.ecs.aws_ecs_task_definition.migrate

CLUSTER="$(tf output -raw cluster_name)"
TASK="$(aws_regional ecs run-task \
  --cluster "$CLUSTER" \
  --task-definition "$(tf output -raw migrate_task_definition)" \
  --launch-type FARGATE \
  --network-configuration "$(tf output -raw migrate_network_config)" \
  --output json)"
if ! TASK_ARN="$(jq -er '.tasks[0].taskArn' <<< "$TASK")"; then
  jq '.failures' <<< "$TASK" >&2
  exit 1
fi
aws_regional ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK_ARN"
TASK_STATUS="$(aws_regional ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" \
  --query 'tasks[0].{exitCode:containers[0].exitCode,reason:stoppedReason}' --output json)"
if ! jq -e '.exitCode == 0' <<< "$TASK_STATUS" >/dev/null; then
  echo "Migração falhou. Consulte /ecs/$CLUSTER no CloudWatch (prefixo migrate)." >&2
  echo "$TASK_STATUS" >&2
  exit 1
fi

echo "==> Atualizando serviços"
tf apply "${RELEASE[@]}"

SERVICES=(api worker)
if [[ -n "$FRONTEND_TAG" ]]; then
  SERVICES+=(frontend)
fi
SERVICE_NAMES=()
for service in "${SERVICES[@]}"; do
  SERVICE_NAMES+=("$(tf output -raw "${service}_service_name")")
done
aws_regional ecs wait services-stable --cluster "$CLUSTER" --services "${SERVICE_NAMES[@]}"

for index in "${!SERVICES[@]}"; do
  service="${SERVICE_NAMES[index]}"
  expected="$(tf output -raw "${SERVICES[index]}_task_definition")"
  running="$(aws_regional ecs describe-services --cluster "$CLUSTER" --services "$service" \
    --query 'services[0].deployments[?status==`PRIMARY`].taskDefinition | [0]' --output text)"
  if [[ "$running" != "$expected" ]]; then
    echo "O serviço $service estabilizou com outra revisão: $running (esperada: $expected)." >&2
    exit 1
  fi
done

URL="$(tf output -raw public_url)"
API_URL="$URL"
if [[ -n "$FRONTEND_TAG" ]]; then
  API_URL="$URL/api"
  curl --fail --silent --show-error --retry 5 --retry-all-errors --max-time 15 "$URL/healthz" >/dev/null
fi
curl --fail --silent --show-error --retry 5 --retry-all-errors --max-time 15 "$API_URL/health/ready" |
  jq -e '.status == "ok" and .database == "ok"' >/dev/null
if [[ -n "$FRONTEND_TAG" ]]; then
  echo "Frontend: $URL/"
fi
echo "API: $API_URL/docs"
