#!/usr/bin/env bash
# Publica o backend na EC2 traco-hml-app com docker compose (plano B ao ECS).
# Uso: EC2_HOST=<ip> FIREBASE_PROJECT_ID=<id> CORS_ORIGINS=https://<site>.vercel.app ./scripts/deploy-ec2.sh
# Pré-requisito: chave em ~/.ssh/traco-hml.pem e SSH liberado para o seu IP no SG traco-hml-app.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="ec2-user@${EC2_HOST:?defina EC2_HOST}"
CHAVE="${EC2_KEY:-$HOME/.ssh/traco-hml.pem}"
SSH=(ssh -i "$CHAVE" -o StrictHostKeyChecking=accept-new "$HOST")
# Projeto do Compose próprio do NestJS: o volume do Postgres do backend Python (projeto "traco")
# tem o schema do Alembic e faria o `prisma migrate deploy` falhar com P3005.
PROJETO=traco-nest
COMPOSE="docker compose -p $PROJETO -f docker-compose.yml -f docker-compose.aws.yml"

echo "==> Copiando o código (sem dados, .env locais nem frontend)"
rsync -az --delete -e "ssh -i $CHAVE -o StrictHostKeyChecking=accept-new" \
  --exclude .git --exclude frontend --exclude node_modules --exclude infra \
  --exclude '.env' \
  --exclude '.venv' --exclude '__pycache__' --exclude '.terraform' \
  "$ROOT/" "$HOST:/opt/traco/"

echo "==> Configuração da instância"
# O .env da raiz fica só na instância (fora do Git) e alimenta o docker-compose.aws.yml.
if [[ -n "${FIREBASE_PROJECT_ID:-}" ]]; then
  "${SSH[@]}" "cd /opt/traco && umask 077 && touch .env && sed -i '/^FIREBASE_PROJECT_ID=/d' .env && printf 'FIREBASE_PROJECT_ID=%s\n' '$FIREBASE_PROJECT_ID' >> .env"
fi
if [[ -n "${CORS_ORIGINS:-}" ]]; then
  "${SSH[@]}" "cd /opt/traco && umask 077 && touch .env && sed -i '/^CORS_ORIGINS=/d' .env && printf 'CORS_ORIGINS=%s\n' '$CORS_ORIGINS' >> .env"
fi

echo "==> Backend Python antigo: backup do banco e parada (o volume fica, para voltar atrás)"
# shellcheck disable=SC2016 # o bloco roda na instância; as expansões são de lá.
"${SSH[@]}" 'set -e; cd /opt/traco
  if docker compose -p traco ps -q postgres 2>/dev/null | grep -q .; then
    mkdir -p ~/backups
    arq=~/backups/traco-python-$(date +%Y%m%d-%H%M%S).sql.gz
    docker compose -p traco exec -T postgres pg_dumpall -U traco | gzip > "$arq"
    echo "backup: $arq"
  fi
  docker compose -p traco down --remove-orphans 2>/dev/null || true'

echo "==> docker compose up ($PROJETO)"
"${SSH[@]}" "cd /opt/traco && $COMPOSE up -d --build --remove-orphans"

echo "==> Esperando /health/ready"
for _ in $(seq 1 60); do
  if curl -fsS -m 5 "http://${EC2_HOST}/health/ready" >/dev/null 2>&1; then
    echo "==> OK: http://${EC2_HOST}/health/ready"
    exit 0
  fi
  sleep 5
done
echo "A API não ficou pronta em 5 min. Logs: ssh ... 'cd /opt/traco && $COMPOSE logs --tail 80 api migrate'" >&2
exit 1
