#!/usr/bin/env bash
# Publica uma versão no ambiente hml, depois do corte (infra/RUNBOOK-NEST.md):
#   imagens no ECR → terraform apply com as tags → migração → espera os serviços.
# Uso: AWS_PROFILE=hackalucas1 ./scripts/deploy-backend.sh
# Não serve para o corte em si (Cloud Map, repositórios e `migrate resolve`: ver o runbook).
# O indexador roda por agendamento do EventBridge e a migração é a tarefa `migrate`, que
# aplica `prisma migrate deploy` e define a senha do papel traco_app.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF_DIR="$ROOT/infra/envs/hml"
tf() { terraform -chdir="$TF_DIR" "$@"; }

TAG="$("$ROOT/scripts/publicar-imagens-nest.sh" | tail -n 1)"

echo "==> terraform apply (tag $TAG)"
tf apply -var "api_image_tag=$TAG" -var "indexador_image_tag=$TAG" \
  -var "similaridade_image_tag=$TAG" -var "processamento_image_tag=$TAG" \
  -var "migrate_image_tag=$TAG"

CLUSTER="$(tf output -raw cluster_name)"

rodar_tarefa() { # nome, task definition, configuração de rede
  local arn code
  arn="$(aws ecs run-task --cluster "$CLUSTER" --task-definition "$2" --launch-type FARGATE \
    --network-configuration "$3" --query 'tasks[0].taskArn' --output text)"
  aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$arn"
  code="$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$arn" \
    --query 'tasks[0].containers[0].exitCode' --output text)"
  if [[ "$code" != "0" ]]; then
    echo "$1 falhou (exit $code). Veja os logs em /ecs/$CLUSTER (prefixo $1)." >&2
    exit 1
  fi
}

echo "==> Migração"
rodar_tarefa migrate "$(tf output -raw migrate_task_definition)" "$(tf output -raw migrate_network_config)"

echo "==> Aguardando serviços estabilizarem"
aws ecs wait services-stable --cluster "$CLUSTER" --services \
  "$(tf output -raw api_service_name)" \
  "$(tf output -raw worker_service_name)" \
  "$(tf output -raw similaridade_service_name)" \
  "$(tf output -raw processamento_service_name)"

echo "==> OK: http://$(tf output -raw alb_dns_name)/health/ready"
