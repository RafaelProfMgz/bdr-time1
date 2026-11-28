#!/usr/bin/env bash
# Configura no GitHub as regras do repositório. Rodar uma vez, por quem é admin do repo.
#   - Ruleset na main: só entra por PR, com o check "CI ok" verde e N aprovações
#   - Bloqueia push direto, force push e exclusão da main
#   - Ativa secret scanning e push protection (aba Security)
#
# Requisitos: GitHub CLI autenticado (gh auth login) com permissão de admin.
# Uso: ./scripts/setup-github.sh            (1 aprovação)
#      APROVACOES=0 ./scripts/setup-github.sh
set -euo pipefail

REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"
APROVACOES="${APROVACOES:-1}"
RULESET_NAME="proteger-main"

echo "==> Repositório: $REPO"

ruleset_json="$(cat <<EOF
{
  "name": "$RULESET_NAME",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": $APROVACOES,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": true,
        "allowed_merge_methods": ["squash"]
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [{ "context": "CI ok" }]
      }
    }
  ]
}
EOF
)"

existing_id="$(gh api "repos/$REPO/rulesets" --jq ".[] | select(.name == \"$RULESET_NAME\") | .id")"
if [[ -n "$existing_id" ]]; then
  echo "==> Atualizando ruleset $RULESET_NAME (id $existing_id)"
  gh api -X PUT "repos/$REPO/rulesets/$existing_id" --input - <<<"$ruleset_json" >/dev/null
else
  echo "==> Criando ruleset $RULESET_NAME"
  gh api -X POST "repos/$REPO/rulesets" --input - <<<"$ruleset_json" >/dev/null
fi

echo "==> Ativando secret scanning e push protection"
gh api -X PATCH "repos/$REPO" --input - >/dev/null <<'EOF'
{
  "security_and_analysis": {
    "secret_scanning": { "status": "enabled" },
    "secret_scanning_push_protection": { "status": "enabled" }
  }
}
EOF

echo "==> Ativando reporte privado de vulnerabilidades (SECURITY.md)"
gh api -X PUT "repos/$REPO/private-vulnerability-reporting" >/dev/null

echo "==> Merge só por squash e branch apagada após o merge"
gh api -X PATCH "repos/$REPO" --input - >/dev/null <<'EOF'
{
  "allow_squash_merge": true,
  "allow_merge_commit": false,
  "allow_rebase_merge": false,
  "delete_branch_on_merge": true,
  "squash_merge_commit_title": "PR_TITLE",
  "squash_merge_commit_message": "PR_BODY"
}
EOF

echo "==> Pronto. Confira em https://github.com/$REPO/settings/rules e /settings/security_analysis"
