#!/usr/bin/env bash
# Publica no ECR as cinco imagens do corte, com o SHA do commit como tag:
#   api (backend/), migrate (backend/prisma/Dockerfile), indexador (indexador/),
#   similaridade (workers/similaridade/) e processamento (workers/processamento/).
# Não roda terraform apply nem troca o tráfego (ver infra/RUNBOOK-NEST.md, passos 2 e 3).
# Uso: com credenciais da AWS no ambiente, ex.: AWS_PROFILE=hackalucas1 ./scripts/publicar-imagens-nest.sh
# Pré-requisito: repositórios criados (runbook, passo 2: terraform apply -target=module.repos).
# A última linha da saída padrão é o SHA publicado.
# As tarefas rodam em ARM64 (cpu_architecture no módulo ecs). Fora de uma máquina arm64 o build
# precisa de QEMU (docker run --privileged --rm tonistiigi/binfmt --install arm64).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF_DIR="$ROOT/infra/envs/hml"

if [[ -n "$(git -C "$ROOT" status --porcelain backend indexador workers)" ]]; then
  echo "Há mudanças não commitadas em backend/, indexador/ ou workers/. Faça commit antes." >&2
  exit 1
fi

TAG="$(git -C "$ROOT" rev-parse --short HEAD)"
PLATAFORMA="${PLATAFORMA:-linux/arm64}"

# Com o state vazio, "terraform output" sai com código 0 e saída vazia: testar o valor.
REPOS="$(terraform -chdir="$TF_DIR" output -json ecr_repositorios 2>/dev/null || true)"
for nome in api indexador similaridade processamento migrate; do
  if [[ -z "$(jq -r ".$nome // empty" <<<"${REPOS:-null}" 2>/dev/null)" ]]; then
    echo "Repositório ECR '$nome' não existe no state. Rode o passo 2 do infra/RUNBOOK-NEST.md." >&2
    exit 1
  fi
done

url() { jq -r ".$1" <<<"$REPOS"; }
REGISTRY="$(url api)"
REGISTRY="${REGISTRY%%/*}"

existe_no_ecr() { aws ecr describe-images --repository-name "${1#*/}" --image-ids imageTag="$2" >/dev/null 2>&1; }
aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY" >&2

publicar() { # nome, contexto, [argumentos extras do docker build]
  local u; u="$(url "$1")"
  echo "==> Imagem $u:$TAG" >&2
  if existe_no_ecr "$u" "$TAG"; then
    echo "    já existe no ECR, pulando build" >&2
  else
    docker build --platform "$PLATAFORMA" "${@:3}" -t "$u:$TAG" "$2" >&2
    docker push "$u:$TAG" >&2
  fi
}

publicar api           "$ROOT/backend"
publicar migrate       "$ROOT/backend" -f "$ROOT/backend/prisma/Dockerfile"
publicar indexador     "$ROOT/indexador"
publicar similaridade  "$ROOT/workers/similaridade"
publicar processamento "$ROOT/workers/processamento"

cat >&2 <<MSG
==> Publicado. Em infra/envs/hml/terraform.tfvars:
    api_image_tag           = "$TAG"
    migrate_image_tag       = "$TAG"
    indexador_image_tag     = "$TAG"
    similaridade_image_tag  = "$TAG"
    processamento_image_tag = "$TAG"
MSG
echo "$TAG"
