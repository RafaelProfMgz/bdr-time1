#!/usr/bin/env bash
# Popula o banco local com a pasta de uma obra da BDR e reindexa tudo no Meilisearch.
#
# Uso: ./scripts/seed.sh "<pasta da obra>" [opções do importar-obra]
#   ./scripts/seed.sh ~/obras/723-Fazenda --criar-empresa "Construtora X"
#   ./scripts/seed.sh ~/obras/723-Fazenda --empresa-id <uuid> --nome-obra "Fazenda 723"
#
# Precisa do Docker Compose no ar (`docker compose up -d`). Etapas:
#   1. migrações (Prisma); 2. importação da obra (comando importar-obra do backend, que roda
#   no contêiner da API com a pasta montada somente leitura); 3. reindexação completa no
#   contêiner do indexador, o único com a chave de escrita do Meilisearch.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ $# -lt 1 || ! -d "$1" ]]; then
  echo "Uso: $0 \"<pasta da obra>\" [--empresa-id UUID | --criar-empresa NOME] [--nome-obra NOME] [--dry-run]" >&2
  exit 1
fi
PASTA="$(cd "$1" && pwd)"
shift
# --project-directory carrega também o docker-compose.override.yml (emulador do Firebase).
COMPOSE=(docker compose --project-directory "$ROOT")

echo "==> 1/3 Migrações"
"${COMPOSE[@]}" run --rm migrate

echo "==> 2/3 Importação da obra"
# DB_USER e DB_PASSWORD (papel dono) só valem neste comando: ele cria ou procura a empresa pelo nome.
"${COMPOSE[@]}" run --rm --no-deps -v "$PASTA:/obra:ro" \
  -e DB_USER=traco -e DB_PASSWORD=traco_local \
  api node dist/src/comandos/importar-obra.js /obra "$@"

echo "==> 3/3 Indexação no Meilisearch"
"${COMPOSE[@]}" up -d --build indexador
"${COMPOSE[@]}" run --rm indexador --uma-vez --reindexar

echo "==> Pronto."
