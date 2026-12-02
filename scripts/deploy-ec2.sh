#!/usr/bin/env bash
# Publica o backend na EC2 traco-hml-app com docker compose (o caminho ECS precisa de roles IAM
# que o usuário de deploy não pode criar).
# Uso: AWS_PROFILE=TRACO ./scripts/deploy-ec2.sh
# Tudo vem da AWS, nada de variável local obrigatória:
#   - IP: a instância em execução com a tag Name=traco-hml-app (ou EC2_HOST=<ip>)
#   - chave SSH: EC2_KEY, ~/.ssh/traco-hml.pem ou o segredo traco-hml/ec2-ssh-key
#   - .env da instância: o segredo traco-hml/ec2-env, reescrito a cada deploy
# Os segredos são guardados com scripts/segredos-ec2.sh. Pré-requisito: SSH liberado para o seu
# IP no security group traco-hml-app.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SEGREDOS="$ROOT/scripts/segredos-ec2.sh"
export AWS_PAGER=""
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [[ -z "${EC2_HOST:-}" ]]; then
  EC2_HOST="$(aws ec2 describe-instances \
    --filters Name=tag:Name,Values=traco-hml-app Name=instance-state-name,Values=running \
    --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)"
  if [[ -z "$EC2_HOST" || "$EC2_HOST" == "None" ]]; then
    echo "Nenhuma instância traco-hml-app em execução. Defina EC2_HOST ou suba a instância." >&2
    exit 1
  fi
fi
HOST="ec2-user@$EC2_HOST"

CHAVE="${EC2_KEY:-$HOME/.ssh/traco-hml.pem}"
if [[ ! -f "$CHAVE" ]]; then
  CHAVE="$TMP/chave.pem"
  "$SEGREDOS" baixar-chave "$CHAVE"
fi
SSH=(ssh -i "$CHAVE" -o StrictHostKeyChecking=accept-new "$HOST")
# Projeto do Compose próprio do NestJS: o volume do Postgres do backend Python (projeto "traco")
# tem o schema do Alembic e faria o `prisma migrate deploy` falhar com P3005.
PROJETO=traco-nest
COMPOSE="docker compose -p $PROJETO -f docker-compose.yml -f docker-compose.aws.yml"

# Antes de copiar qualquer coisa: sem o .env o compose da instância não sobe.
"$SEGREDOS" gerar-env >"$TMP/env"

echo "==> Copiando o código para $EC2_HOST (sem dados, .env locais nem frontend)"
# Exclusões com / ficam presas à raiz: "infra" sozinho pegaria também backend/src/infra.
rsync -az --delete -e "ssh -i $CHAVE -o StrictHostKeyChecking=accept-new" \
  --exclude /.git --exclude /frontend --exclude /infra --exclude node_modules \
  --exclude '.env' \
  --exclude '.venv' --exclude '__pycache__' --exclude '.terraform' \
  "$ROOT/" "$HOST:/opt/traco/"

echo "==> .env da instância (segredo traco-hml/ec2-env)"
# Vai pelo stdin do SSH: os valores não aparecem na linha de comando nem no log.
"${SSH[@]}" 'cd /opt/traco && umask 077 && cat > .env.novo && mv .env.novo .env' <"$TMP/env"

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
