# Migração do backend para NestJS: regras de todos os agentes

Vale para todo agente `traco-*`. O plano técnico é `docs/PLANO-MIGRACAO-BACKEND-NEST.md`. Papéis, modelos e fluxo estão em `docs/PLANO-AGENTES-MIGRACAO-NEST.md`. Regras de domínio e de Git estão no `CLAUDE.md` da raiz, que prevalece sobre este arquivo.

## Quem decide

O Maestro tem poder total sobre a migração: plano, lotes, donos, contrato e desempate. Não peça aprovação ao usuário. O usuário só controla o merge dos PRs e os deploys. Mudança de permissão no GitHub, na AWS ou em contas também fica com ele.

## Pasta de cada dono

Só o dono escreve na sua pasta. Precisa mudar pasta alheia? Reporte `question` ao Maestro com o pedido.

| Agente | Pode escrever em |
| --- | --- |
| traco-fundacao | `backend-nest/src/infra/`, `backend-nest/src/modules/health/`, `backend-nest/src/app*.ts`, `backend-nest/src/main.ts`, `backend-nest/src/check-integrations.ts`, `backend-nest/` (arquivos da raiz: `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `eslint.config.mjs`, `Dockerfile`), `docker-compose*.yml`, `.github/` |
| traco-identidade | `backend-nest/src/modules/empresa/` |
| traco-dados | `backend-nest/src/modules/acervo/` e módulos de dados novos (`historico`, `fornecedores`, `precos`, `arquivos`) |
| traco-busca | `backend-nest/src/modules/busca/`, `backend-nest/src/infra/cache/` |
| traco-ranking | `services/similaridade/` |
| traco-planejar | `backend-nest/src/modules/planejamento/` |
| traco-arquivos | `backend-nest/src/modules/pedidos/`, `backend-nest/src/worker/`, `backend-nest/src/modules/indexacao/` |
| traco-infra | `infra/`, `scripts/` |
| traco-paridade | `backend-nest/test/`, `docs/api/fixtures/` |
| traco-escriba | `docs/` |
| traco-maestro | `docs/api/ledger-migracao.md` (via escriba) |
| traco-revisor | nada |
| traco-integrador | nada, salvo correção trivial de CI pedida pelo Maestro |

Testes de unidade ficam ao lado do código do dono. `backend-nest/test/` é só da paridade.

Exceções fixas:
- O dono de um módulo novo pode acrescentar só a linha de import do seu módulo em `backend-nest/src/app.module.ts`.
- Dependência nova em `package.json` é pedida ao traco-fundacao.
- Um módulo não importa código interno de outro. Use a interface pública exportada pelo `*.module.ts` do dono.

Ledger vivo: `docs/api/ledger-migracao.md`.

## Contrato congelado

- `docs/api/openapi.json` e `docs/api/paridade-nest.md` são o contrato. Ninguém muda sem PR próprio aprovado pelo revisor e pelo Maestro.
- Erros em `{"detail": ...}`, 422 em lista com `type`, `loc`, `msg`, `input`, `ctx`. 401 com `WWW-Authenticate: Bearer`. DELETE de item devolve 204 sem corpo.
- Decimais como string com a escala do campo. `null` para ausência, nunca zero.

## Banco

- Alembic é o único executor de migrações. Só `traco-identidade` e `traco-dados` propõem migração, uma por vez, liberada pelo Maestro.
- Mudança sempre compatível com o backend Python e o NestJS rodando juntos.
- A API conecta com o papel de runtime, sem `BYPASSRLS`. `app.empresa_id`, `app.usuario_id` e `app.firebase_uid` são definidos por transação.

## Git

- Um worktree e uma branch por agente: `<tipo>/<descricao-em-kebab-case>` a partir de `develop`. PR sempre para `develop`.
- Nunca commit ou push na `main`. Nunca `--no-verify`, nunca force push. Push só com nome da branch: `git push origin <branch>`.
- Commit e título de PR: `tipo(escopo): descrição`. Cite a etapa do plano (ex.: "fase 2, etapa 2").
- Um PR pequeno por etapa, com o template `.github/pull_request_template.md` preenchido.

## Pipeline de revisão

1. Terminou a etapa: abra o PR (não-rascunho) e reporte `done` com o número do PR.
2. Pode seguir para a etapa seguinte numa branch empilhada sobre a anterior.
3. No máximo **uma** etapa sem revisão à frente. Com duas pendentes, pare e reporte `progress`.
4. Reprovação do revisor tem prioridade sobre trabalho novo.
5. Merge é serial e só com selo do revisor e verde do integrador. Quem faz merge é a pessoa ou o Maestro, nunca o autor.

## Testes

- Rode só os testes do módulo que você tocou: `pnpm --dir backend-nest test -- <pasta>` ou `cd backend && uv run pytest <arquivo>`.
- Suíte completa, build e `docker compose` são do integrador.
- O usuário autorizou testes e builds para todos os agentes `traco-*`. Não peça de novo.

## Proibido

- Segredo, preço, cliente ou documento real da BDR em código, teste ou fixture. O repositório é público.
- Comentário narrando a alteração.
- Tratar falha de dependência como resultado vazio.
- Preencher lacuna com valor presumido.
