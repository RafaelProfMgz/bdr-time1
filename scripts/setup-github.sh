#!/usr/bin/env bash
# Configura no GitHub as regras do repositório. Rodar uma vez, por quem é admin do repo.
#   - Rulesets na develop e na main: só entra por PR, com o check "CI ok" verde e N aprovações
#   - Bloqueiam push direto, force push e exclusão das branches protegidas
#   - Só o papel admin faz merge na develop e na main (os outros abrem PR, mas não mergeiam)
#   - Ativa secret scanning e push protection (aba Security)
#
# Requisitos: GitHub CLI autenticado (gh auth login) com permissão de admin.
# Uso: ./scripts/setup-github.sh            (1 aprovação)
#      APROVACOES=0 ./scripts/setup-github.sh
set -euo pipefail

REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"
APROVACOES="${APROVACOES:-1}"

echo "==> Repositório: $REPO"

configurar_ruleset() {
  local branch="$1" metodo="$2"
  local ruleset_name="proteger-$branch" ruleset_json existing_id
  ruleset_json="$(cat <<EOF
{
  "name": "$ruleset_name",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/$branch"], "exclude": [] } },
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
        "allowed_merge_methods": ["$metodo"]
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

  existing_id="$(gh api "repos/$REPO/rulesets" --jq ".[] | select(.name == \"$ruleset_name\") | .id")"
  if [[ -n "$existing_id" ]]; then
    echo "==> Atualizando ruleset $ruleset_name (id $existing_id)"
    gh api -X PUT "repos/$REPO/rulesets/$existing_id" --input - <<<"$ruleset_json" >/dev/null
  else
    echo "==> Criando ruleset $ruleset_name"
    gh api -X POST "repos/$REPO/rulesets" --input - <<<"$ruleset_json" >/dev/null
  fi
}

# Bloqueia qualquer atualização da branch; só o papel admin (id 5) passa, e só por PR.
# Os nomes são os dos rulesets já criados no repositório, para atualizar em vez de duplicar.
configurar_so_admin() {
  local branch="$1"
  local ruleset_name="$branch: só o admin faz merge" ruleset_json existing_id
  ruleset_json="$(cat <<EOF
{
  "name": "$ruleset_name",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/$branch"], "exclude": [] } },
  "bypass_actors": [{ "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "pull_request" }],
  "rules": [{ "type": "update" }]
}
EOF
)"

  existing_id="$(gh api "repos/$REPO/rulesets" --jq ".[] | select(.name == \"$ruleset_name\") | .id")"
  if [[ -n "$existing_id" ]]; then
    echo "==> Atualizando ruleset $ruleset_name (id $existing_id)"
    gh api -X PUT "repos/$REPO/rulesets/$existing_id" --input - <<<"$ruleset_json" >/dev/null
  else
    echo "==> Criando ruleset $ruleset_name"
    gh api -X POST "repos/$REPO/rulesets" --input - <<<"$ruleset_json" >/dev/null
  fi
}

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

echo "==> Habilitando squash e merge commit, preservando branches depois do merge"
gh api -X PATCH "repos/$REPO" --input - >/dev/null <<'EOF'
{
  "allow_squash_merge": true,
  "allow_merge_commit": true,
  "allow_rebase_merge": false,
  "delete_branch_on_merge": false,
  "squash_merge_commit_title": "PR_TITLE",
  "squash_merge_commit_message": "PR_BODY"
}
EOF

configurar_ruleset develop squash
configurar_ruleset main merge
configurar_so_admin develop
configurar_so_admin main

echo "==> Pronto. Confira em https://github.com/$REPO/settings/rules e /settings/security_analysis"
