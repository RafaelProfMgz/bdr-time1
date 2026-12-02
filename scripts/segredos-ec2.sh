#!/usr/bin/env bash
# Segredos do deploy na EC2 traco-hml-app, guardados no AWS Secrets Manager:
#   traco-hml/ec2-ssh-key  chave privada SSH do par "traco-hml" (texto do .pem)
#   traco-hml/ec2-env      objeto JSON com o .env da instância (FIREBASE_PROJECT_ID, CORS_ORIGINS,
#                          FIREBASE_CREDENTIALS_JSON...), lido pelo docker-compose.aws.yml
# A instância não tem role IAM: quem lê os segredos é a máquina que faz o deploy (deploy-ec2.sh),
# com as credenciais da AWS do ambiente (ex.: AWS_PROFILE=TRACO).
#
# Uso:
#   ./scripts/segredos-ec2.sh guardar-chave <arquivo.pem>   cria ou atualiza a chave SSH
#   ./scripts/segredos-ec2.sh guardar-env <arquivo .env>    cria ou atualiza o .env (substitui tudo)
#   ./scripts/segredos-ec2.sh ver-env                       lista só os nomes das variáveis
#   ./scripts/segredos-ec2.sh baixar-chave <destino>        grava a chave com permissão 600
#   ./scripts/segredos-ec2.sh gerar-env                     imprime o .env (usado pelo deploy)
# Nenhum comando imprime valores, exceto gerar-env, que o deploy manda direto pelo SSH.
set -euo pipefail

SEGREDO_CHAVE="${EC2_SEGREDO_CHAVE:-traco-hml/ec2-ssh-key}"
SEGREDO_ENV="${EC2_SEGREDO_ENV:-traco-hml/ec2-env}"
export AWS_PAGER=""

existe() { aws secretsmanager describe-secret --secret-id "$1" >/dev/null 2>&1; }

guardar() { # nome, arquivo com o valor, descrição
  if existe "$1"; then
    aws secretsmanager put-secret-value --secret-id "$1" --secret-string "file://$2" >/dev/null
    echo "Segredo $1 atualizado (nova versão)."
  else
    aws secretsmanager create-secret --name "$1" --description "$3" \
      --secret-string "file://$2" --tags Key=Projeto,Value=traco Key=Uso,Value=deploy-ec2 >/dev/null
    echo "Segredo $1 criado."
  fi
}

ler() { # nome
  if ! aws secretsmanager get-secret-value --secret-id "$1" --query SecretString --output text 2>/dev/null; then
    echo "Não consegui ler o segredo $1. Ele existe? Guarde com: $0 $2" >&2
    exit 1
  fi
}

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

case "${1:-}" in
  guardar-chave)
    arq="${2:?informe o arquivo .pem}"
    grep -q 'PRIVATE KEY' "$arq" || { echo "$arq não parece uma chave privada." >&2; exit 1; }
    guardar "$SEGREDO_CHAVE" "$arq" "Chave SSH do par traco-hml (EC2 traco-hml-app)"
    ;;

  guardar-env)
    arq="${2:?informe o arquivo .env}"
    # KEY=VALOR por linha; ignora vazias e comentários; tira aspas simples ou duplas em volta.
    jq -Rn '[inputs | sub("\r$"; "") | select(test("^\\s*(#|$)") | not)
      | capture("^\\s*(export\\s+)?(?<k>[A-Za-z_][A-Za-z0-9_]*)=(?<v>.*)$")
      | .v |= (if test("^\".*\"$") or test("^'"'"'.*'"'"'$") then .[1:-1] else . end)
      | {key: .k, value: .v}] | from_entries' "$arq" >"$TMP/env.json"
    jq -e 'has("FIREBASE_PROJECT_ID")' "$TMP/env.json" >/dev/null \
      || { echo "$arq não tem FIREBASE_PROJECT_ID, que o docker-compose.aws.yml exige." >&2; exit 1; }
    echo "Variáveis: $(jq -r 'keys | join(", ")' "$TMP/env.json")"
    guardar "$SEGREDO_ENV" "$TMP/env.json" "Arquivo .env da EC2 traco-hml-app (JSON)"
    ;;

  ver-env)
    ler "$SEGREDO_ENV" "guardar-env <arquivo .env>" | jq -r 'keys[]'
    ;;

  baixar-chave)
    destino="${2:?informe o destino}"
    ( umask 077; ler "$SEGREDO_CHAVE" "guardar-chave <arquivo.pem>" >"$destino" )
    chmod 600 "$destino"
    ;;

  gerar-env)
    # Valores entre aspas simples: o Compose não interpola nada dentro delas. Um objeto JSON
    # (ex.: FIREBASE_CREDENTIALS_JSON) vira uma linha só.
    ler "$SEGREDO_ENV" "guardar-env <arquivo .env>" | jq -r --arg q "'" '
      to_entries[]
      | .value |= (. as $v | if type == "string"
          then (try (fromjson | if type == "object" then tojson else error end) catch $v)
          else tojson end)
      | if (.value | test("['"'"'\n]")) then error("valor de \(.key) tem aspas simples ou quebra de linha")
        else "\(.key)=\($q)\(.value)\($q)" end'
    ;;

  *)
    sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
    exit 1
    ;;
esac
