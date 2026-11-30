#!/usr/bin/env bash
# Publica no ECR as imagens da API NestJS e do ranking, com o SHA do commit como tag.
#   build → push das duas imagens; imprime as tags para o terraform.tfvars.
# Não roda o terraform apply completo nem troca o tráfego (ver infra/RUNBOOK-NEST.md).
# Uso: AWS_PROFILE=hackalucas1 ./scripts/publicar-imagens-nest.sh
# Pré-requisitos: nest_habilitado = true e similaridade_registry_arn no terraform.tfvars.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF_DIR="$ROOT/infra/envs/hml"
tf() { terraform -chdir="$TF_DIR" "$@"; }

if ! grep -Eq '^[[:space:]]*nest_habilitado[[:space:]]*=[[:space:]]*true' "$TF_DIR/terraform.tfvars"; then
  echo "Defina nest_habilitado = true em infra/envs/hml/terraform.tfvars antes de publicar." >&2
  exit 1
fi

if [[ -n "$(git -C "$ROOT" status --porcelain backend-nest services/similaridade)" ]]; then
  echo "Há mudanças não commitadas em backend-nest/ ou services/similaridade/. Faça commit antes." >&2
  exit 1
fi

TAG="$(git -C "$ROOT" rev-parse --short HEAD)"

# Com o state vazio, "terraform output -raw" sai com código 0 e saída vazia: testar o valor.
if [[ -z "$(tf output -raw ecr_nest_url 2>/dev/null)" || -z "$(tf output -raw ecr_similaridade_url 2>/dev/null)" ]]; then
  echo "==> Primeira vez: criando só os repositórios do ECR"
  tf apply -target='module.ecr_nest' -target='module.ecr_similaridade' \
    -var "nest_image_tag=$TAG" -var "similaridade_image_tag=$TAG"
fi

NEST_URL="$(tf output -raw ecr_nest_url)"
SIMILARIDADE_URL="$(tf output -raw ecr_similaridade_url)"
REGISTRY="${NEST_URL%%/*}"

existe_no_ecr() { aws ecr describe-images --repository-name "${1#*/}" --image-ids imageTag="$2" >/dev/null 2>&1; }
aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"

publicar() { # url, contexto
  echo "==> Imagem $1:$TAG"
  if existe_no_ecr "$1" "$TAG"; then
    echo "    já existe no ECR, pulando build"
  else
    docker build --platform linux/amd64 -t "$1:$TAG" "$2"
    docker push "$1:$TAG"
  fi
}

publicar "$NEST_URL" "$ROOT/backend-nest"
publicar "$SIMILARIDADE_URL" "$ROOT/services/similaridade"

echo "==> Publicado. Em infra/envs/hml/terraform.tfvars:"
echo "    nest_image_tag         = \"$TAG\""
echo "    similaridade_image_tag = \"$TAG\""
