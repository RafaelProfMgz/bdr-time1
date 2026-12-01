# Migração do backend para NestJS: regras de todos os agentes

Vale para todo agente `traco-*`. O plano técnico é `docs/PLANO-MIGRACAO-BACKEND-NEST.md`. Papéis, modelos e fluxo estão em `docs/PLANO-AGENTES-MIGRACAO-NEST.md`. Regras de domínio e de Git estão no `CLAUDE.md` da raiz, que prevalece sobre este arquivo.

## Quem decide

O Maestro tem poder total sobre a migração: plano, lotes, donos, contrato e desempate. Não peça aprovação ao usuário. O usuário só controla o merge dos PRs e os deploys. Mudança de permissão no GitHub, na AWS ou em contas também fica com ele.

## Custo (vale para todo agente e para o Maestro)

- **Lote pequeno:** no máximo 3 autores por lote. Rotas do mesmo domínio vão juntas num agente e num PR.
- **Modelo:** todo agente `traco-*` roda em `claude-opus-5.5`. O que muda por papel é o esforço de raciocínio (`reasoning_effort`), sempre passado no disparo:
  - `high`: `traco-identidade`, `traco-planejar`, `traco-dados` e revisão de RLS, isolamento entre empresas, segredos ou `infra/`.
  - `medium`: `traco-fundacao`, `traco-busca`, `traco-ranking`, `traco-arquivos`, `traco-infra`, `traco-paridade`, `traco-integrador`, `traco-maestro` e `traco-revisor` na revisão padrão.
  - `low`: `traco-escriba`, tarefas pequenas (remover botão, trocar texto) e re-revisão só do diff da correção.
- **Teto por ação:** 300 créditos por lote, somando autores, revisão e o turno do Maestro. O teto é limite, não meta: lote que vai passar disso é dividido antes de disparar.
- **Só modelos Claude.** Nenhum modelo GPT em nenhum papel, nunca. Todo subagente é disparado com `model: claude-opus-5.5` escrito explicitamente, nunca deixado em `auto` ou no padrão, porque o `auto` pode escolher um GPT.
- **Revisão:** uma só por lote, um agente lendo todos os PRs do lote de uma vez, em esforço `medium`. PR que mexe em RLS, isolamento entre empresas, segredos ou `infra/` é revisado em esforço `high`.
- **O revisor não roda a suíte.** O CI é o teste. O revisor lê o diff e roda no máximo um comando para provar um achado.
- **Segunda revisão só do diff da correção**, em esforço `low`, sem reler o PR inteiro.
- **Só bloqueia:** vazamento entre empresas, segredo, perda de dado, quebra de contrato que o front usa. O resto vira `sugestão` e vai para o lote seguinte.
- **Compose e integração real** só no PR que mexe em banco ou isolamento, e no integrador no fim de cada fase.
- **Ledger:** atualizado uma vez, no fim de cada fase, sem revisão.
- **Integrador:** uma vez no fim de cada fase, não a cada lote.

## Pasta de cada dono

Só o dono escreve na sua pasta. Precisa mudar pasta alheia? Reporte `question` ao Maestro com o pedido.

| Agente | Pode escrever em |
| --- | --- |
| traco-fundacao | `backend/src/infra/`, `backend/src/modules/health/`, `backend/src/app*.ts`, `backend/src/main.ts`, `backend/src/check-integrations.ts`, `backend/` (arquivos da raiz: `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `eslint.config.mjs`, `Dockerfile`), `docker-compose*.yml`, `.github/` |
| traco-identidade | `backend/src/modules/empresa/` |
| traco-dados | `backend/src/modules/acervo/` e módulos de dados novos (`historico`, `fornecedores`, `precos`, `arquivos`) |
| traco-busca | `backend/src/modules/busca/`, `backend/src/infra/cache/` |
| traco-ranking | `workers/similaridade/` |
| traco-planejar | `backend/src/modules/planejamento/` |
| traco-arquivos | `backend/src/modules/pedidos/`, `backend/src/worker/`, `backend/src/modules/indexacao/` |
| traco-infra | `infra/`, `scripts/` |
| traco-paridade | `backend/test/`, `docs/api/fixtures/` |
| traco-escriba | `docs/` |
| traco-maestro | `docs/api/ledger-migracao.md` (via escriba) |
| traco-revisor | nada |
| traco-integrador | nada, salvo correção trivial de CI pedida pelo Maestro |

Testes de unidade ficam ao lado do código do dono. `backend/test/` é só da paridade.

Exceções fixas:
- O dono de um módulo novo pode acrescentar só a linha de import do seu módulo em `backend/src/app.module.ts`.
- Dependência nova em `package.json` é pedida ao traco-fundacao.
- Um módulo não importa código interno de outro. Use a interface pública exportada pelo `*.module.ts` do dono.

Ledger vivo: `docs/api/ledger-migracao.md`.

## Contrato congelado

- `docs/api/openapi.json` e `docs/api/paridade-nest.md` são o contrato. Ninguém muda sem PR próprio aprovado pelo revisor e pelo Maestro.
- Erros em `{"detail": ...}`, 422 em lista com `type`, `loc`, `msg`, `input`, `ctx`. 401 com `WWW-Authenticate: Bearer`. DELETE de item devolve 204 sem corpo.
- Decimais como string com a escala do campo. `null` para ausência, nunca zero.

## Corte (decisão do usuário)

- Não há convivência: o backend Python deixou de existir e o NestJS sobe no lugar dele no mesmo deploy, na mesma porta (8000) e com o mesmo contrato.
- Estrutura final: `backend/` (NestJS), `workers/` com os serviços Python privados (`workers/similaridade/` com sklearn e `workers/processamento/` com PDF, planilhas e texto; a transcrição é do Amazon Transcribe Streaming, chamado pela API), `indexador/` (Node, contêiner próprio) e `frontend/`.
- O indexador do Meilisearch tem pasta e contêiner próprios e roda de tempos em tempos, fora da API.

## Banco

- **Prisma** (`backend/prisma/`) é o único executor de migrações. Políticas de RLS, papéis e `set_config` ficam em SQL dentro das migrações Prisma. As consultas sensíveis a RLS continuam em `pg` parametrizado.
- Só `traco-identidade` e `traco-dados` propõem migração, uma por vez, liberada pelo Maestro.
- Nos bancos reais (homologação e produção), quem roda `prisma migrate deploy` é o usuário. Agente só roda migração em banco local descartável.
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
5. Merge é serial e só com selo do revisor e verde do integrador. Só o Maestro faz merge em `develop`, nunca o autor.
6. **Nada na `main` sem pedido expresso da pessoa**: nem PR `develop -> main`, nem merge, tag, deploy, `terraform apply` ou mudança de permissão. A `main` publica o deploy.

## Testes

- Rode só os testes do módulo que você tocou: `pnpm --dir backend test -- <pasta>` ou `cd workers/<serviço> && uv run pytest <arquivo>`.
- Suíte completa, build e `docker compose` são do integrador.
- O usuário autorizou testes e builds para todos os agentes `traco-*`. Não peça de novo.

## Proibido

- Segredo, preço, cliente ou documento real da BDR em código, teste ou fixture. O repositório é público.
- Comentário narrando a alteração.
- Tratar falha de dependência como resultado vazio.
- Preencher lacuna com valor presumido.
