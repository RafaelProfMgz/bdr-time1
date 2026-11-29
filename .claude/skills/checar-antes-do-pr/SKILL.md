---
name: checar-antes-do-pr
description: Roda localmente os mesmos checks do CI (lint, testes, build, Terraform, segredos) apenas nas pastas alteradas em relação à main. Use antes de abrir PR ou quando o usuário perguntar se o CI vai passar.
---

# Checar antes do PR

## 1. Descobrir o que mudou

```bash
git fetch origin main --quiet
git diff --name-only origin/main...HEAD
git status --short
```

Rode só os blocos das pastas alteradas. Pare no primeiro erro, corrija e rode de novo.

## 2. Backend (`backend/**`)

```bash
cd backend
uv sync --frozen
uv run ruff check .
uv run ruff format --check .
uv run pytest -q
```

Se mudou `Dockerfile` ou dependências e o Docker estiver disponível: `docker build backend`.
Se mudou `docker-compose.yml`: `docker compose config -q` na raiz.
Se mudou rota ou schema: `uv run python -m app.scripts.exportar_openapi` e commit de `docs/api/openapi.json`.
Se mudou modelo em `app/models/`, confirme que existe migração nova em `migrations/versions/`.

## 3. Frontend (`frontend/**`)

O front não tem Docker (vai para a Vercel); o CI usa `npm` e o `package-lock.json`.

```bash
cd frontend
npm ci
npm run lint
npm run typecheck
npm run build
```

## 4. Infra (`infra/**`, `scripts/**`)

```bash
terraform fmt -check -recursive infra
terraform -chdir=infra/envs/hml init -backend=false -input=false && terraform -chdir=infra/envs/hml validate
terraform -chdir=infra/bootstrap init -backend=false -input=false && terraform -chdir=infra/bootstrap validate
shellcheck scripts/*.sh   # se instalado
```

## 5. Segurança (sempre)

```bash
git ls-files | grep -E '(^|/)\.env($|\.)|\.pem$|\.key$|\.tfstate|terraform\.tfvars$|backend\.hcl$' | grep -v '\.example$'
gitleaks git --redact .   # se instalado
```

O primeiro comando deve sair vazio.

## 6. Resultado

Resuma para o usuário o que passou e o que falhou, com o comando que falhou e a causa.
Não declare "o CI vai passar" para pastas que não foram checadas.
