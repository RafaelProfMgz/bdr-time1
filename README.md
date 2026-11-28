# bdr-time1: Orçamentos Inteligentes (HackaLucas · BDR)

> *O histórico da obra a serviço do próximo orçamento.*

Biblioteca pesquisável de referências técnicas de obras anteriores da BDR. O orçamentista informa o que sabe do pedido e encontra obras semelhantes, com quantitativos e o link para o documento de origem.

- Desafio: [docs/HackaLucas-BDR.md](docs/HackaLucas-BDR.md)
- Plano do MVP (fases e etapas): [docs/PLANEJAMENTO-MVP.md](docs/PLANEJAMENTO-MVP.md)

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `backend/` | API FastAPI + worker de extração (Python 3.12, `uv`, Docker) |
| `frontend/` | Next.js 16 + TypeScript (Vercel) |
| `infra/` | Terraform da AWS (ECS Fargate, RDS, S3, SQS, Secrets Manager) |
| `scripts/` | Deploy do backend e configuração do GitHub |
| `.github/` | CI, template de PR e validador do PR |
| `.claude/`, `*/.claude/` | Skills do Claude Code (globais e por projeto) |

## Primeiros passos

Pré-requisitos: Git, Node 22, Docker, [uv](https://docs.astral.sh/uv/). Terraform 1.10+ só para quem mexe em `infra/`.

```bash
git clone git@github.com:RafaelProfMgz/bdr-time1.git && cd bdr-time1
npm install                       # instala os hooks do Git (Husky). Obrigatório.
docker compose up --build         # Postgres, MinIO, ElasticMQ, API e worker
# API: http://localhost:8000/docs   MinIO: http://localhost:9001

cd backend && uv sync             # para rodar testes e lint fora do Docker
cd ../frontend && npm ci && npm run dev    # http://localhost:3000
```

---

## Como contribuir

Estamos num hackathon: o objetivo é entregar rápido **sem quebrar a main**. A main precisa estar sempre pronta para a demonstração.

### Regras do grupo

1. **Ninguém commita nem dá push na `main`.** Tudo entra por Pull Request.
2. **PR pequeno e de um assunto só.** Mire em PRs revisáveis em até 15 minutos. Tarefa grande vira vários PRs.
3. **Puxe a main com frequência** (`git pull --rebase origin main`) para evitar conflito no fim do evento.
4. **Combine no grupo quem pega cada etapa** do [plano](docs/PLANEJAMENTO-MVP.md) antes de começar, para ninguém fazer a mesma coisa.
5. **Avise no grupo quando abrir PR.** Revisar PR de colega tem prioridade sobre começar tarefa nova.
6. **CI vermelho na sua branch é problema seu; na main é problema de todos.** Se a main quebrar, a próxima tarefa de quem quebrou é consertar.
7. **Nada de segredo, `.env` ou documento da BDR no repositório.** O repositório é **público**.
8. **Nunca use `--no-verify` nem force push.** Se um hook falhou, corrija a causa.

### Passo a passo

```bash
git switch main && git pull --rebase origin main
git switch -c feat/importar-planilhas          # 1. branch no padrão

# ... código ...

git add <arquivos>
git commit -m "feat(backend): importa planilhas de quantitativos"   # 2. commit no padrão
git push -u origin feat/importar-planilhas      # 3. push da branch
# 4. abra o PR no GitHub e preencha o template
```

Com Claude Code: `/checar-antes-do-pr` roda os checks locais e `/abrir-pr` faz o fluxo inteiro.

### Padrões

**Branch:** `<tipo>/<descricao-em-kebab-case>`, como `feat/busca-similaridade`, `fix/cors-vercel` ou `infra/rds-backup`.

**Commit e título do PR:** [Conventional Commits](https://www.conventionalcommits.org/pt-br/), no formato `tipo(escopo): descrição`.

| Tipo | Quando usar |
|---|---|
| `feat` | Funcionalidade nova |
| `fix` | Correção de bug |
| `docs` | Só documentação |
| `refactor` | Mudança interna sem alterar comportamento |
| `test` | Só testes |
| `perf` | Desempenho |
| `ci` | GitHub Actions, hooks |
| `infra` | Terraform, Docker, deploy |
| `chore` | Dependências, configs, limpeza |

Escopos: `backend`, `frontend`, `infra`, `ci`, `docs`.

**Pull Request:** o [template](.github/pull_request_template.md) abre sozinho. As seções abaixo são obrigatórias, e o CI reprova o PR se alguma estiver vazia:

- **O que foi feito**
- **Causa / motivo**: o problema ou a etapa do plano que motivou a mudança
- **Como foi feito**: a abordagem e as alternativas descartadas
- **Como testar**
- **Impacto e riscos**: escreva "Nenhum" se não houver

### O que é verificado e onde

| Momento | Verificação | Onde está |
|---|---|---|
| `git commit` | Bloqueia commit na `main` | `.husky/pre-commit` |
| `git commit` | Nome da branch no padrão | `.husky/pre-commit` |
| `git commit` | Bloqueia `.env`, `*.pem`, `*.key`, `*.tfstate`, `terraform.tfvars`, `backend.hcl` | `.husky/pre-commit` |
| `git commit` | Lint e formatação dos arquivos alterados: Ruff (Python), ESLint (TS), `terraform fmt` | `*/.lintstagedrc.json` |
| `git commit` | Mensagem em Conventional Commits | `commitlint.config.mjs` |
| `git push` | Bloqueia push para a `main` | `.husky/pre-push` |
| PR | Branch, título e template preenchido | job **Regras do PR** |
| PR | Segredos no histórico (gitleaks) e arquivos `.env` versionados | job **Segurança** |
| PR | Backend: Ruff, formatação e pytest; build e hadolint da imagem Docker | jobs **Backend** |
| PR | Frontend: ESLint, TypeScript e `next build` | job **Frontend** |
| PR | Infra: `terraform fmt`, `validate`, tflint e shellcheck | job **Infra** |
| Merge | Check **CI ok** verde, 1 aprovação, conversas resolvidas, só squash | Ruleset do GitHub |
| Push no GitHub | Secret scanning com push protection | Settings → Security |

Os jobs de backend, frontend e infra só rodam quando a pasta correspondente mudou. O check **CI ok** junta todos os resultados e é o único exigido no merge.

Os hooks locais avisam cedo, mas podem ser contornados. Quem garante as regras é o ruleset do GitHub e o CI.

### Configuração do GitHub (admin, uma vez)

```bash
gh auth login
./scripts/setup-github.sh                 # 1 aprovação por PR
APROVACOES=0 ./scripts/setup-github.sh    # se o time preferir só o CI
```

O script:
- cria o ruleset `proteger-main`, que exige PR com o check **CI ok** e bloqueia push direto, force push e exclusão da branch;
- ativa o **secret scanning** e o **push protection** em Settings → Security;
- deixa o merge só por squash e apaga a branch depois do merge.

Se preferir pelo navegador: Settings → Rules → Rulesets, e Settings → Advanced Security.

## Deploy

- **Frontend:** a Vercel publica a cada merge na main, com `Root Directory = frontend` e a variável `NEXT_PUBLIC_API_URL`.
- **Backend:** `AWS_PROFILE=bdr-hml ./scripts/deploy-backend.sh`. Detalhes na seção 1.8 do [plano](docs/PLANEJAMENTO-MVP.md).
