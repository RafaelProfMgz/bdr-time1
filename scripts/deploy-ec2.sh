#!/usr/bin/env bash
# Publica o backend na EC2 traco-hml-app com docker compose (plano B ao ECS).
# Uso: EC2_HOST=<ip> ./scripts/deploy-ec2.sh
# Pré-requisito: chave em ~/.ssh/traco-hml.pem e SSH liberado para o seu IP no SG traco-hml-app.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="ec2-user@${EC2_HOST:?defina EC2_HOST}"
SSH=(ssh -i "$HOME/.ssh/traco-hml.pem" -o StrictHostKeyChecking=accept-new "$HOST")

echo "==> Copiando o código (sem dados, .env locais nem frontend)"
rsync -az --delete -e "ssh -i $HOME/.ssh/traco-hml.pem -o StrictHostKeyChecking=accept-new" \
  --exclude .git --exclude frontend --exclude node_modules --exclude infra \
  --exclude '.env' \
  --exclude '.venv' --exclude '__pycache__' --exclude '.terraform' \
  "$ROOT/" "$HOST:/opt/traco/"

echo "==> Configuração da instância"
# O .env da raiz fica só na instância (fora do Git) e alimenta o docker-compose.aws.yml.
if [[ -n "${FIREBASE_PROJECT_ID:-}" ]]; then
  "${SSH[@]}" "cd /opt/traco && umask 077 && sed -i '/^FIREBASE_PROJECT_ID=/d' .env 2>/dev/null; printf 'FIREBASE_PROJECT_ID=%s\n' '$FIREBASE_PROJECT_ID' >> .env"
fi
if [[ -n "${CORS_ORIGINS:-}" ]]; then
  "${SSH[@]}" "cd /opt/traco && sed -i '/^CORS_ORIGINS=/d' .env && printf 'CORS_ORIGINS=%s\n' '$CORS_ORIGINS' >> .env"
fi

echo "==> docker compose up"
"${SSH[@]}" 'cd /opt/traco && docker compose -f docker-compose.yml -f docker-compose.aws.yml up -d --build --remove-orphans'

echo "==> OK: http://${EC2_HOST}/health"
