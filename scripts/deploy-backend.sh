#!/usr/bin/env bash
# Publica somente uma nova imagem do backend em homologação.
set -euo pipefail

exec "$(dirname "$0")/deploy.sh" --backend-only "$@"
