#!/usr/bin/env bash
# Popula o banco local com a pasta de uma obra da BDR e reindexa tudo no Meilisearch.
#
# Uso: ./scripts/seed.sh "<pasta da obra>" [opções do popular_bdr]
#   ./scripts/seed.sh ~/obras/723-Fazenda --cliente "Cliente X" --email voce@exemplo.com
#
# Precisa do Docker Compose no ar (`docker compose up -d`). Etapas:
#   1. migrações; 2. seed (app.popular_bdr); 3. reindexação completa (app.indexar_tudo),
#   que roda no container do indexador, o único com a chave de escrita do Meilisearch.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ $# -lt 1 || ! -d "$1" ]]; then
  echo "Uso: $0 \"<pasta da obra>\" [--cliente NOME] [--email EMAIL] [--remover-ficticios] ..." >&2
  exit 1
fi
PASTA="$1"
shift

echo "==> 1/3 Migrações"
(cd "$ROOT/backend" && uv run alembic upgrade head)

echo "==> 2/3 Seed da obra"
(cd "$ROOT/backend" && uv run python -m app.popular_bdr "$PASTA" "$@")

echo "==> 3/3 Indexação no Meilisearch"
docker compose -f "$ROOT/docker-compose.yml" up -d --build indexador-busca
docker compose -f "$ROOT/docker-compose.yml" exec -T indexador-busca python -m app.indexar_tudo

echo "==> Pronto."
