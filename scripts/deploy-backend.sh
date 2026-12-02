#!/usr/bin/env bash
# Publica uma versão no ambiente hml, depois do corte (infra/RUNBOOK-NEST.md):
#   imagens no ECR → terraform apply com as tags → migração → espera os serviços.
# Local: com credenciais da AWS no ambiente (ex.: AWS_PROFILE=hackalucas1 ./scripts/deploy-backend.sh).
#   Usa o init já feito com backend.hcl e o apply pede confirmação.
# CI (CI=true, .github/workflows/deploy-backend.yml): sem perguntas. Faz terraform init com
#   TF_STATE_BUCKET, TF_STATE_KEY e AWS_REGION, grava o plano, resume-o em GITHUB_STEP_SUMMARY e só
#   aplica se ele mexer apenas em task definitions e serviços ECS. Outra mudança é feita à mão.
# Não serve para o corte em si (Cloud Map, repositórios e `migrate resolve`: ver o runbook).
# O indexador roda por agendamento do EventBridge e a migração é a tarefa `migrate`, que
# aplica `prisma migrate deploy` e define as senhas dos papéis traco_app e traco_indexador.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF_DIR="$ROOT/infra/envs/hml"
tf() { terraform -chdir="$TF_DIR" "$@"; }
EM_CI="${CI:-false}"

if [[ -n "${TF_STATE_BUCKET:-}" ]]; then
  echo "==> terraform init"
  tf init -input=false -reconfigure \
    -backend-config="bucket=$TF_STATE_BUCKET" \
    -backend-config="key=${TF_STATE_KEY:-hml/terraform.tfstate}" \
    -backend-config="region=${AWS_REGION:?defina AWS_REGION}" \
    -backend-config="encrypt=true" \
    -backend-config="use_lockfile=true"
elif [[ "$EM_CI" == "true" ]]; then
  echo "No CI, defina TF_STATE_BUCKET (e AWS_REGION) para o terraform init." >&2
  exit 1
fi

if ! grep -Eq '^[[:space:]]*ecs_ativo[[:space:]]*=[[:space:]]*true' "$TF_DIR/terraform.tfvars" 2>/dev/null; then
  echo "O ECS está desligado (ecs_ativo = true ausente em infra/envs/hml/terraform.tfvars)." >&2
  echo "O backend roda na EC2: ./scripts/deploy-ec2.sh. Ligar o ECS exige permissão de criar roles IAM." >&2
  exit 1
fi

TAG="$("$ROOT/scripts/publicar-imagens-nest.sh" | tail -n 1)"
VARS=(-var "api_image_tag=$TAG" -var "indexador_image_tag=$TAG"
  -var "similaridade_image_tag=$TAG" -var "processamento_image_tag=$TAG"
  -var "migrate_image_tag=$TAG")

# Entrada: "ações<TAB>tipo<TAB>endereço" por linha. Saída: as linhas que o deploy automático não
# aplica. Passam só create, update e substituição de task definition e update no lugar de serviço
# ECS; delete puro desregistraria a revisão que o rollback usa.
filtrar_fora_do_deploy() {
  awk -F'\t' '!(($2 == "aws_ecs_task_definition" && $1 ~ /^(create|update|delete\+create|create\+delete)$/) ||
    ($2 == "aws_ecs_service" && $1 == "update"))'
}

resumo() {
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then cat >>"$GITHUB_STEP_SUMMARY"; else cat >/dev/null; fi
}

if [[ "$EM_CI" == "true" ]]; then
  PLANO="deploy.tfplan"
  trap 'rm -f "$TF_DIR/$PLANO"' EXIT
  # O log do run é público: o diff completo (ARNs, rede, environment dos contêineres) vai para um
  # arquivo do runner, que some com ele. Só o resumo abaixo sai no log.
  SAIDA_PLANO="${RUNNER_TEMP:-$(mktemp -d)}/terraform-plan.txt"
  echo "==> terraform plan (tag $TAG)"
  if ! tf plan -input=false -lock-timeout=5m -no-color -out="$PLANO" "${VARS[@]}" >"$SAIDA_PLANO" 2>&1; then
    echo "terraform plan falhou. Últimas linhas de erro:" >&2
    grep -E '^(Error|│ Error)' "$SAIDA_PLANO" | tail -n 20 >&2 || true
    exit 1
  fi

  # O JSON do plano traz valores sensíveis em claro: só endereços e ações saem daqui.
  MUDANCAS="$(tf show -json "$PLANO" | jq -r '
    .resource_changes[]? | select(.change.actions != ["no-op"] and .change.actions != ["read"])
    | "\(.change.actions | join("+"))\t\(.type)\t\(.address)"')"
  FORA_DO_DEPLOY="$(filtrar_fora_do_deploy <<<"$MUDANCAS")"

  {
    echo "### terraform plan (tag \`$TAG\`)"
    if [[ -z "$MUDANCAS" ]]; then
      echo "Nenhuma mudança."
    else
      echo "| Ação | Recurso |"
      echo "| --- | --- |"
      awk -F'\t' '{ printf "| %s | `%s` |\n", $1, $3 }' <<<"$MUDANCAS"
    fi
    if [[ -n "$FORA_DO_DEPLOY" ]]; then
      echo
      echo "**Recusado:** o plano mexe em recursos além de task definitions e serviços ECS. Aplique à mão (infra/RUNBOOK-NEST.md)."
    fi
  } | resumo

  if [[ -n "$FORA_DO_DEPLOY" ]]; then
    echo "O plano mexe em recursos além de task definitions e serviços ECS:" >&2
    awk -F'\t' '{ print "  " $1 " " $3 }' <<<"$FORA_DO_DEPLOY" >&2
    echo "Aplique essa mudança à mão (infra/RUNBOOK-NEST.md); o deploy automático não a aplica." >&2
    exit 1
  fi

  echo "==> terraform apply (tag $TAG)"
  tf apply -input=false -lock-timeout=5m "$PLANO"
else
  echo "==> terraform apply (tag $TAG)"
  tf apply "${VARS[@]}"
fi

CLUSTER="$(tf output -raw cluster_name)"

rodar_tarefa() { # nome, task definition, configuração de rede
  local arn code
  arn="$(aws ecs run-task --cluster "$CLUSTER" --task-definition "$2" --launch-type FARGATE \
    --network-configuration "$3" --query 'tasks[0].taskArn' --output text)"
  if [[ -z "$arn" || "$arn" == "None" ]]; then
    echo "$1: o ECS não iniciou a tarefa." >&2
    exit 1
  fi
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
echo "Deploy da tag \`$TAG\` concluído: migração e serviços estáveis." | resumo
