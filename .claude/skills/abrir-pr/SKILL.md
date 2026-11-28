---
name: abrir-pr
description: Cria branch no padrão, faz commit Conventional Commits, envia e abre o Pull Request preenchendo o template do repositório (o que foi feito, causa/motivo, como foi feito, como testar, impacto). Use quando o usuário pedir para subir, enviar ou abrir PR das mudanças.
disable-model-invocation: true
---

# Abrir PR

Siga na ordem. Pare e pergunte ao usuário se algo estiver ambíguo (escopo, tipo, motivo).

## 1. Conferir o estado

```bash
git status --short
git branch --show-current
git diff --stat
```

- Se houver arquivo sensível (`.env`, `*.pem`, `*.tfstate`, `terraform.tfvars`, documentos em `backend/data/`), **não** inclua e avise o usuário.
- Se as mudanças misturam assuntos diferentes, proponha dividir em mais de um PR.

## 2. Branch

Se estiver na `main` ou numa branch fora do padrão, crie uma:

```bash
git switch -c <tipo>/<descricao-em-kebab-case>
```

Tipos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `infra`, `perf`.

## 3. Checks locais

Rode a skill `/checar-antes-do-pr`, ou pelo menos os comandos das pastas alteradas. Não siga com falha.

## 4. Commit

```bash
git add <arquivos da mudança>
git commit -m "<tipo>(<escopo>): <descrição curta no imperativo>"
```

Escopos: `backend`, `frontend`, `infra`, `ci`, `docs`. Os hooks (Husky) validam branch, mensagem e lint.
**Nunca** use `--no-verify`. Se um hook falhar, corrija a causa.

## 5. Push e PR

```bash
git push -u origin "$(git branch --show-current)"
gh pr create --base main --title "<tipo>(<escopo>): <descrição>" --body-file /tmp/pr-body.md
```

Monte `/tmp/pr-body.md` a partir de `.github/pull_request_template.md`, preenchendo **todas** as seções obrigatórias:

- **O que foi feito**: lista objetiva das mudanças.
- **Causa / motivo**: o problema ou a etapa do `docs/PLANEJAMENTO-MVP.md` que motivou.
- **Como foi feito**: abordagem e alternativas descartadas.
- **Como testar**: comandos e passos reproduzíveis.
- **Impacto e riscos**: migrações, infra, custos AWS, quebras. Se não houver, "Nenhum".
- **Referência**: etapa do plano e/ou issue.

Remova os comentários `<!-- -->` e marque o checklist com honestidade.

Antes de criar o PR, valide branch, título e corpo com o mesmo script do CI (job **Regras do PR**):

```bash
PR_BRANCH="$(git branch --show-current)" PR_TITLE="<título>" PR_BODY="$(cat /tmp/pr-body.md)" \
  python3 .github/scripts/check_pr.py
```

Não abra o PR enquanto o script acusar erro.
Se o `gh` não estiver instalado, entregue ao usuário o título e o corpo prontos e o link
`https://github.com/RafaelProfMgz/traco-time/compare/main...<branch>`.

## 6. Depois de abrir

Informe o link do PR e lembre que o merge exige o check **CI ok** verde e a aprovação de um colega.
