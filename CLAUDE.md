# CLAUDE.md: Traço (monorepo HackaLucas · BDR)

Biblioteca pesquisável de referências técnicas de obras anteriores da BDR, para agilizar novos orçamentos.
Contexto do desafio: `docs/HackaLucas-BDR.md`. Plano do MVP com fases e etapas: `docs/PLANEJAMENTO-MVP.md`.
Ao implementar algo, cite a etapa do plano (ex.: "etapa 2.5") no PR.

## Estrutura

| Pasta | O quê | Instruções |
|---|---|---|
| `backend/` | API FastAPI + worker SQS, Python 3.12, `uv`, Docker | `backend/CLAUDE.md` |
| `frontend/` | Next.js 16 + TypeScript, roda fora do Docker, deploy na Vercel | `frontend/CLAUDE.md` |
| `infra/` | Terraform da AWS (ECS Fargate, RDS, S3, SQS) | seção 1.8 do plano |
| `scripts/` | `deploy-backend.sh`, `setup-github.sh` | |
| `.github/` | CI, template de PR, validador do PR | |

## Regras de domínio (valem para todo o código)

- **Nunca preencher lacuna com valor presumido.** Campo não encontrado é `não identificado`/`None`, nunca média, zero ou estimativa.
- **Todo valor extraído guarda a origem:** obra, arquivo, revisão, página ou aba/linha, trecho.
- **Nada entra na base consultável sem revisão humana** (status aprovado).
- A ferramenta **não** dimensiona estruturas nem recomenda soluções de engenharia; só apresenta referências históricas.
- Documentos e dados da BDR são confidenciais: nunca enviar a serviços externos não aprovados, nunca commitar (`backend/data/` é ignorado).
- O repositório é **público**. Nada de segredos, preços ou dados de clientes em código, testes ou fixtures.

## Fluxo de Git (obrigatório, os hooks bloqueiam o que estiver fora)

- Nunca commitar nem dar push na `main`. Trabalhe numa branch `<tipo>/<descricao-em-kebab-case>`.
- Tipos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `infra`, `perf`.
- Commits e título do PR: `tipo(escopo): descrição` (Conventional Commits). Escopos usuais: `backend`, `frontend`, `infra`, `ci`, `docs`.
- PR preenchendo todas as seções do template `.github/pull_request_template.md`. O merge exige o check **CI ok** verde.
- Nunca usar `--no-verify` nem force push.
- Para abrir PR, use a skill `/abrir-pr`. Antes, rode `/checar-antes-do-pr`.

## Comandos

```bash
npm install                      # raiz: instala os hooks (Husky)
docker compose up --build        # só backend: Postgres, Meilisearch, MinIO, ElasticMQ, API (:8000), worker e indexador
cd backend && uv run pytest      # testes do backend
cd frontend && npm run dev       # front em :3000 (fora do Docker)
```
