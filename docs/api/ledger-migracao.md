# Ledger da migração para NestJS

Status usados: `feita`, `em andamento`, `parcial` e `pendente`.

## 1. Matriz das 44 operações

Legenda de Onde: `E` = `backend-nest/src/modules/empresa/presentation/http/empresa.controller.ts`, `A` = `backend-nest/src/modules/acervo/presentation/http/acervo.controller.ts`, `Hi` = `backend-nest/src/modules/acervo/presentation/http/historico.controller.ts`, `H` = `backend-nest/src/modules/health/presentation/http/health.controller.ts`, `B` = `backend-nest/src/modules/busca/presentation/http/busca.controller.ts`, `P` = `backend-nest/src/modules/acervo/presentation/http/precos.controller.ts`, `F` = `backend-nest/src/modules/acervo/presentation/http/fornecedores.controller.ts`.

A coluna Lacuna lista o que ainda diverge do legado (`docs/api/openapi.json`) ou ainda não tem teste.

| Método | Caminho | Status | Onde | Lacuna | Dono |
| --- | --- | --- | --- | --- | --- |
| GET | `/armazens` | feita | Hi + `infra/historico-postgres.ts` | — | traco-dados |
| GET | `/armazens/{armazem_id}` | feita | Hi + `historico-postgres.ts` | — | traco-dados |
| GET | `/arquivos` | pendente | — | — | traco-dados (steering) · ver R10 |
| POST | `/arquivos` | pendente | — | Upload por URL assinada | traco-dados (steering) |
| POST | `/arquivos/{documento_id}/confirmar` | pendente | — | 409 em execução | traco-dados (steering) |
| GET | `/arquivos/{documento_id}/url` | pendente | — | `expira_em_segundos` 300 | traco-dados (steering) |
| GET | `/auth/me` | feita | E | — | traco-identidade |
| GET | `/busca/historico` | feita | B + `infra/busca-postgres.ts` | `offset`/`proximo_offset` | traco-busca |
| GET | `/busca/itens` | feita | B + `infra/busca-postgres.ts` | `offset`/`proximo_offset` | traco-busca |
| GET | `/busca/orcamentos` | feita | B + `infra/busca-postgres.ts` | só `limite` | traco-busca |
| GET | `/busca/textos` | feita | B + `infra/busca-postgres.ts` | `offset`/`proximo_offset` | traco-busca |
| POST | `/empresas` | feita | E | — | traco-identidade |
| GET | `/empresas/ativa` | feita | E | — | traco-identidade |
| GET | `/fornecedores` | feita | F + `infra/fornecedores-postgres.ts` | — | traco-dados |
| POST | `/fornecedores` | feita | F + `infra/fornecedores-postgres.ts` | 409 em execução | traco-dados |
| GET | `/fornecedores/{fornecedor_id}` | feita | F + `infra/fornecedores-postgres.ts` | — | traco-dados |
| GET | `/health` | feita | H | — | traco-fundacao |
| GET | `/health/ready` | feita | H | — | traco-fundacao |
| GET | `/membros` | feita | E | — | traco-identidade |
| POST | `/membros` | feita | E | — | traco-identidade |
| GET | `/obras` | feita | A + `infra/acervo-postgres.ts` | — | traco-dados |
| GET | `/obras/{obra_id}` | feita | A + `acervo-postgres.ts` | — | traco-dados |
| GET | `/obras/{obra_id}/historico` | feita | Hi + `historico-postgres.ts` | — | traco-dados |
| GET | `/obras/{obra_id}/orcamento` | feita | Hi + `historico-postgres.ts` | — | traco-dados |
| GET | `/obras/{obra_id}/propostas` | feita | Hi + `historico-postgres.ts` | — | traco-dados |
| GET | `/obras/{obra_id}/quantitativos` | feita | Hi + `historico-postgres.ts` | — | traco-dados |
| GET | `/orcamentos` | feita | A + `infra/orcamentos-postgres.ts` | — | traco-dados |
| POST | `/orcamentos` | pendente | — | 422 com `ctx.max_length` lido pelo front | traco-dados |
| GET | `/orcamentos/{orcamento_id}` | feita | A + `orcamentos-postgres.ts` | — | traco-dados |
| PATCH | `/orcamentos/{orcamento_id}` | pendente | — | — | traco-dados |
| POST | `/orcamentos/{orcamento_id}/itens` | pendente | — | — | traco-dados |
| DELETE | `/orcamentos/{orcamento_id}/itens/{item_id}` | pendente | — | 204 sem corpo | traco-dados |
| PATCH | `/orcamentos/{orcamento_id}/itens/{item_id}` | pendente | — | — | traco-dados |
| POST | `/pedidos/arquivo` | pendente | — | multipart | traco-arquivos |
| POST | `/pedidos/transcricao` | pendente | — | multipart, transcrição local | traco-arquivos |
| POST | `/planejamento/assistente` | pendente | — | Bedrock | traco-planejar |
| POST | `/planejamento/semelhantes` | pendente | — | Depende de `services/similaridade/` (existe desde #43) e do módulo `planejamento` | traco-planejar (+ traco-ranking) |
| GET | `/planos` | feita | E | — | traco-identidade |
| GET | `/precos` | feita | P + `infra/precos-postgres.ts` | `limite`/`deslocamento` | traco-dados |
| GET | `/precos/{preco_id}` | feita | P + `infra/precos-postgres.ts` | — | traco-dados |
| POST | `/precos/{preco_id}/revisao` | feita | P + `infra/precos-postgres.ts` | `insumo:gerenciar` | traco-dados |
| GET | `/propostas` | feita | A + `orcamentos-postgres.ts` | — | traco-dados |
| GET | `/referencias` | feita | A + `acervo-postgres.ts` | — | traco-dados |
| GET | `/referencias/{obra_id}` | feita | A + `acervo-postgres.ts` | — | traco-dados |

Nas 13 rotas de acervo, o `x-permissao`, o `operationId`, as tags e os status de erro conferem com o legado (#46).

## 2. Fases e etapas

| Etapa | Status | Evidência |
| --- | --- | --- |
| 0.1 Matriz de contratos | feita | `docs/api/paridade-nest.md` tem as 44 linhas. Proxy, multipart, decimais e datas estão em "Fronteiras HTTP" |
| 0.2 Cenários de referência | parcial | Fixtures `traco-legado-v1` e casos congelados do ranking em `docs/api/fixtures/` (#42). `docs/api/medir-legado.py` e os p50/p95 estão em `referencia-migracao-nest.md`. Pendente: medição em homologação (volume de candidatos, p50 e p95 fora do ambiente local) |
| 0.3 Inventário de processos e dados | feita (documentada) | A cadeia de migrações do legado vai até `backend/migrations/versions/20261129_0018_*`. O worker só registra o ID. `infra/` não declara `multi_az` |
| 0.4 Integração em `develop` | parcial | `.github/workflows/ci.yml` tem o job `NestJS · lint, tipos, contrato e imagem` e o job de similaridade, com o agregador `CI ok` (#47). Rulesets do GitHub ainda vazios (R11) |
| 1.1 App TypeScript | feita | Bootstrap NestJS mesclado em #41, com R1 e R2 resolvidos |
| 1.2 Ambiente local | feita | Integração real de empresa e acervo passou com pool padrão e com `DB_POOL_MAX=1` (L1-9) |
| 1.3 Contrato HTTP | parcial | `{"detail"}`, 401 com `WWW-Authenticate`, 204 e `x-permissao` testados. OpenAPI do acervo igual ao legado (#46). 422 com `ctx` em #48. Header `x-empresa-id` e 422 iguais ao contrato em #55. Aberto: OpenAPI 3.0 ou 3.1 |
| 1.4 Papéis e migrações | parcial | O papel de runtime é verificado (`config.ts`, `postgres.service.ts`). A atualização a partir da revisão de homologação não foi ensaiada |
| 2.1 Identidade Firebase | feita | `firebase-identidade.ts` reproduz os erros do legado. Login registrado uma vez por `auth_time` e acesso negado auditado. Integração real passou |
| 2.2 Contexto por transação | feita | `set_config(..., true)` dentro de `BEGIN`, reaplicado a cada transação. Zero, uma e várias empresas tratadas. Unidade de `autorizar` em #45 |
| 2.3 Cadastro, planos e membros | feita | Lock por empresa, contagem de vagas e reaproveitamento das contas `traco-membro-`. Firebase consultado fora do lock desde #44 (R4) |
| 2.4 Isolamento e concorrência | parcial | Integração cobre acesso entre empresas, permissão, cabeçalho e convites simultâneos, nos dois pools (L1-9). Unidade de `autorizar` (#45) amplia a cobertura |
| 3.1 Leituras e escritas por módulo | parcial | 13 leituras do acervo feitas, com contrato igual ao legado (#46). Preços e fornecedores feitos em #52. Escritas de orçamento em andamento (traco-dados) |
| 3.2 Anexos | pendente | Nenhuma rota de `/arquivos` |
| 3.3 Meilisearch | feita | Módulo `busca/` (traco-busca) em #51. Config do Meilisearch em #53 |
| 3.4 Cache | pendente | Sem entrega registrada |
| 3.5 Paridade de leitura e escrita | parcial | Diff semântico de OpenAPI feito em #50 (L1-7). Falta o schema dos corpos 200 |
| 4.1 e 4.2 Serviço de similaridade | feita | `services/similaridade/` com `POST /v1/ranquear` (#43). Divergência intencional: entrada que gera diferença não finita dá 422 |
| 4.3 a 4.5 Planejar | pendente | `src/modules/planejamento/` ainda não tem entrega |
| 5.1 a 5.5 Arquivos, worker e indexação | pendente | Sem entrega registrada |
| 6.1 a 6.5 Homologação e troca | pendente | Sem entrega registrada |

## 3. Verificação

Os comandos rodam em `backend-nest/`: `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build`. O job `NestJS · lint, tipos, contrato e imagem` do CI cobre lint, tipos, contrato e a imagem Docker.

Os testes de integração de empresa e acervo (`test/*.integration.test.ts`) exigem `TRACO_INTEGRATION_URL` e `TRACO_EMULATOR_URL`. Sem essas variáveis, são pulados.

## 4. Riscos

- **R1 (resolvido em #41):** `backend-nest/` está versionado na `develop`.
- **R2 (resolvido em #41):** typecheck do acervo corrigido.
- **R3 (resolvido em #41):** #41 adicionou o teste de isolamento entre empresas nas 13 rotas de acervo (`backend-nest/test/acervo.integration.test.ts`, commit d9ae142). Filtro por `empresa_id` e RLS seguem como defesa em profundidade.
- **R4 (resolvido em #44):** o convite consulta o Firebase fora do lock.
- **R5 (aberto):** `assertReady` roda em toda transação. A latência não foi medida contra o p50 do legado.
- **R6 (resolvido em #48):** o 422 passa a ter `ctx` e `type` do Pydantic.
- **R7 (resolvido em #46):** o OpenAPI do acervo é igual ao legado.
- **R8 (resolvido em #46):** as datas de propostas do acervo usam UTC.
- **R9 (resolvido em #46):** os IDs do acervo saem como inteiros exatos.
- **R10 (resolvido):** O steering define o dono de cada caminho de código, inclusive `src/modules/health/`, `src/check-integrations.ts`, `Dockerfile`, `tsconfig.json`, `eslint.config.mjs` e `pnpm-lock.yaml` (traco-fundacao), e o módulo `arquivos` (traco-dados). A exceção de `app.module.ts` para a linha de import de módulo novo também está definida.
- **R11 (aberto):** O GitHub não tem rulesets (`rulesets` = `[]`). A fila serial e o check `CI ok` não são impostos. Só o usuário muda permissões.
- **Não verificado:** o formato de erro do NestJS para JSON inválido e para rota inexistente. O FastAPI devolve 422 `json_invalid` e "Not Found".

## 5. Próximos itens

Em andamento (lote 4):
- Planejamento (traco-planejar).
- Escritas de orçamento (traco-dados).
- OpenAPI de empresa (traco-identidade).
- Worker SQS (traco-arquivos).
- Terraform ECS desligado (traco-infra).
- Suíte completa (traco-integrador).

Pendentes:
- Anexos `/arquivos` (etapa 3.2).
- Cache (etapa 3.4).
- Schemas dos corpos 200 (etapa 3.5).
- Pedidos (etapas 5.1 e 5.2), comandos de operação (5.3) e indexação (5.5).
- Homologação e troca (etapas 6.2 a 6.5).

Abertos:
- R5: medir o custo de `assertReady` em toda transação.
- R11: ativar rulesets de `develop` e `main`. Só o usuário muda permissões.
- Corpos de `POST /empresas` e `POST /membros` no OpenAPI.
- Status 400, 409 e 503 extras de empresa no OpenAPI (traco-identidade).
- OpenAPI 3.0 ou 3.1 (traco-fundacao).
- Schema dos corpos 200 (etapa 3.5).
