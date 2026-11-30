# Ledger da migração para NestJS: auditoria inicial (rodada 0)

Base: branch local `docs/plano-migracao-backend-nest`, HEAD `4e1f5a1`, com mudanças não commitadas. Todo o `backend-nest/` está **untracked**: a `develop` remota (`4e1f5a1`) não contém nada dele.

Resumo dos números: das 44 operações, 6 estão feitas, 2 de saúde estão feitas, 13 estão parciais (acervo, só leitura) e 23 estão pendentes. O typecheck está vermelho.

## 1. Matriz das 44 operações

Legenda de Onde: `E` = `backend-nest/src/modules/empresa/presentation/http/empresa.controller.ts`, `A` = `backend-nest/src/modules/acervo/presentation/http/acervo.controller.ts`, `H` = `backend-nest/src/modules/health/presentation/http/health.controller.ts`.

A coluna Lacuna usa a comparação entre o OpenAPI gerado pelo NestJS e `docs/api/openapi.json`, feita nesta auditoria (operationId, tags, `x-permissao`, status documentados e parâmetros). "Integração não rodada" quer dizer que existe o teste `test/empresa.integration.test.ts`, mas ele foi pulado: sem Compose não há `TRACO_INTEGRATION_URL`.

| Método | Caminho | Status | Onde | Lacuna | Dono |
| --- | --- | --- | --- | --- | --- |
| GET | `/armazens` | parcial | A + `infra/historico-postgres.ts` | OpenAPI: tags `["Acervo","Histórico"]` (legado `["Histórico"]`), faltam 400/401/403/422/503. Sem nenhum teste. `id` sai como `double precision`. Decimais não comparados com o legado | traco-dados |
| GET | `/armazens/{armazem_id}` | parcial | A + `historico-postgres.ts` | Mesmas lacunas de tags e testes, faltam também 404 e os demais status | traco-dados |
| GET | `/arquivos` | pendente | — | — | traco-dados (steering) · ver risco R10 |
| POST | `/arquivos` | pendente | — | Upload por URL assinada | traco-dados (steering) |
| POST | `/arquivos/{documento_id}/confirmar` | pendente | — | 409 em execução | traco-dados (steering) |
| GET | `/arquivos/{documento_id}/url` | pendente | — | `expira_em_segundos` 300 | traco-dados (steering) |
| GET | `/auth/me` | feita | E | OpenAPI OK. Integração não rodada | traco-identidade |
| GET | `/busca/historico` | pendente | — | `offset`/`proximo_offset` | traco-busca |
| GET | `/busca/itens` | pendente | — | `offset`/`proximo_offset` | traco-busca |
| GET | `/busca/orcamentos` | pendente | — | só `limite` | traco-busca |
| GET | `/busca/textos` | pendente | — | `offset`/`proximo_offset` | traco-busca |
| POST | `/empresas` | feita | E | OpenAPI OK. O 422 não gera `ctx` nem os `type` do Pydantic (R6). Integração não rodada | traco-identidade |
| GET | `/empresas/ativa` | feita | E | OpenAPI OK. Integração não rodada | traco-identidade |
| GET | `/fornecedores` | pendente | — | — | traco-dados |
| POST | `/fornecedores` | pendente | — | 409 em execução | traco-dados |
| GET | `/fornecedores/{fornecedor_id}` | pendente | — | — | traco-dados |
| GET | `/health` | feita | H | OpenAPI e teste de contrato OK | sem dono no steering (proposto: traco-fundacao) |
| GET | `/health/ready` | feita | H | OpenAPI, 503 com `detail` e teste de contrato OK | sem dono no steering (proposto: traco-fundacao) |
| GET | `/membros` | feita | E | OpenAPI OK. Integração não rodada | traco-identidade |
| POST | `/membros` | feita | E | OpenAPI OK. Firebase chamado com lock aberto (R4). Integração não rodada | traco-identidade |
| GET | `/obras` | parcial | A + `infra/acervo-postgres.ts` | Tags duplicadas `["Acervo","Acervo"]`, faltam 400/401/403/422/503. Sem testes. `LIMIT 6` confere com o legado | traco-dados |
| GET | `/obras/{obra_id}` | parcial | A + `acervo-postgres.ts` | Faltam status, tags duplicadas. Paginação `offset` existe, mas não foi testada | traco-dados |
| GET | `/obras/{obra_id}/historico` | parcial | A + `historico-postgres.ts` | Tags, status e testes | traco-dados |
| GET | `/obras/{obra_id}/orcamento` | parcial | A + `historico-postgres.ts` | Parâmetro `fonte` ausente do OpenAPI, mais tags, status e testes. `limite`/`deslocamento` não testados | traco-dados |
| GET | `/obras/{obra_id}/propostas` | parcial | A + `historico-postgres.ts` | Tags, status e testes. `id` em `double precision` | traco-dados |
| GET | `/obras/{obra_id}/quantitativos` | parcial | A + `historico-postgres.ts` | Tags, status e testes | traco-dados |
| GET | `/orcamentos` | parcial | A + `infra/orcamentos-postgres.ts` | Tags, status e testes. Formato de `criado_em` não comparado | traco-dados |
| POST | `/orcamentos` | pendente | — | 422 com `ctx.max_length` lido pelo front | traco-dados |
| GET | `/orcamentos/{orcamento_id}` | parcial | A + `orcamentos-postgres.ts` | Tags, status e testes | traco-dados |
| PATCH | `/orcamentos/{orcamento_id}` | pendente | — | — | traco-dados |
| POST | `/orcamentos/{orcamento_id}/itens` | pendente | — | — | traco-dados |
| DELETE | `/orcamentos/{orcamento_id}/itens/{item_id}` | pendente | — | 204 sem corpo | traco-dados |
| PATCH | `/orcamentos/{orcamento_id}/itens/{item_id}` | pendente | — | — | traco-dados |
| POST | `/pedidos/arquivo` | pendente | — | multipart | traco-arquivos |
| POST | `/pedidos/transcricao` | pendente | — | multipart, transcrição local | traco-arquivos |
| POST | `/planejamento/assistente` | pendente | — | Bedrock | traco-planejar |
| POST | `/planejamento/semelhantes` | pendente | — | depende de `services/similaridade/`, que não existe | traco-planejar (+ traco-ranking) |
| GET | `/planos` | feita | E | OpenAPI OK. Integração não rodada | traco-identidade |
| GET | `/precos` | pendente | — | `limite`/`deslocamento` | traco-dados |
| GET | `/precos/{preco_id}` | pendente | — | — | traco-dados |
| POST | `/precos/{preco_id}/revisao` | pendente | — | `insumo:gerenciar` | traco-dados |
| GET | `/propostas` | parcial | A + `orcamentos-postgres.ts` | Tags, status e testes. A data `::date` depende do fuso da sessão (R8) | traco-dados |
| GET | `/referencias` | parcial | A + `acervo-postgres.ts` | Tags, status e testes | traco-dados |
| GET | `/referencias/{obra_id}` | parcial | A + `acervo-postgres.ts` | Tags, status e testes | traco-dados |

Nas 13 rotas de acervo, o `x-permissao` e o `operationId` conferem com o legado.

## 2. Fases e etapas

| Etapa | Status | Evidência |
| --- | --- | --- |
| 0.1 Matriz de contratos | feita | `docs/api/paridade-nest.md` tem as 44 linhas. Proxy, multipart, decimais e datas estão em "Fronteiras HTTP" |
| 0.2 Cenários de referência | parcial | `docs/api/medir-legado.py` e os p50/p95 estão em `referencia-migracao-nest.md`. A pasta `docs/api/fixtures/` não existe. O volume de candidatas em homologação não foi medido |
| 0.3 Inventário de processos e dados | feita (documentada) | Conferi três pontos: a cadeia vai até `backend/migrations/versions/20261129_0018_*`, `backend/app/worker.py:27-29` só registra o ID e `infra/` não declara `multi_az`. O restante não foi reconferido |
| 0.4 Integração em `develop` | parcial | O `.github/workflows/ci.yml` aceita `develop` e tem o job `nest`, mas não está commitado. Consulta ao vivo no GitHub: `rulesets` = `[]`, `develop` e `main` com `protected: false` |
| 1.1 App TypeScript | parcial | Config validada, log JSON com `X-Request-Id`, filtro de erro, CORS, `enableShutdownHooks`, sondas, Dockerfile e job de CI existem. O typecheck está vermelho |
| 1.2 Ambiente local | parcial (não verificado em execução) | O serviço `api-nest` está no perfil `nest` do `docker-compose.override.yml` (não commitado). `src/infra/config/config.ts:35-37` recusa o emulador fora de `local`. O Compose não subiu nesta auditoria |
| 1.3 Contrato HTTP | parcial | `{"detail"}`, 401 com `WWW-Authenticate`, 204 e `x-permissao` estão testados. O 422 não gera `ctx`. O OpenAPI do acervo diverge. `/redoc` não é servido, e o inventário não encontrou quem o consuma |
| 1.4 Papéis e migrações | parcial | O papel de runtime é verificado (`config.ts:45-48`, `postgres.service.ts:20-35`). A atualização a partir da revisão de homologação não foi ensaiada |
| 2.1 Identidade Firebase | feita (código) | `firebase-identidade.ts` reproduz o mapeamento de erros do legado (`backend/app/services/firebase.py`). O login é registrado uma vez por `auth_time` e o acesso negado é auditado. Integração não rodada |
| 2.2 Contexto por transação | feita (código) | `set_config(..., true)` dentro de `BEGIN` e reaplicado a cada transação (`acesso-postgres.ts`, método `contexto`). Zero, uma e várias empresas tratadas em `empresa.service.ts:99-118` |
| 2.3 Cadastro, planos e membros | feita (código) | Lock por empresa, contagem de vagas e reaproveitamento das contas `traco-membro-`. Ver R4 |
| 2.4 Isolamento e concorrência | parcial | O teste de integração cobre acesso entre empresas, permissão, cabeçalho e convites simultâneos. Não cobre permissão removida, vínculo inativo nem acesso cruzado no acervo. Não há testes de unidade em `src/` |
| 3.1 Leituras e escritas por módulo | parcial | 13 leituras feitas. Escritas, preços e fornecedores pendentes. Sem testes |
| 3.2 Anexos | pendente | Nenhuma rota de `/arquivos` |
| 3.3 Meilisearch | pendente | Não existe `src/modules/busca/` |
| 3.4 Cache | pendente | Não existe `src/infra/cache/` |
| 3.5 Paridade de leitura e escrita | pendente | Não há teste comparativo para o acervo |
| 4.1 a 4.5 Ranking e Planejar | pendente | Não existem `services/similaridade/` nem `src/modules/planejamento/` |
| 5.1 a 5.5 Arquivos, worker e indexação | pendente | Não existem `pedidos/`, `worker/` nem `indexacao/` |
| 6.1 a 6.5 Homologação e troca | pendente | Nenhuma referência ao NestJS em `infra/` |

## 3. Install, lint, typecheck, testes e build

Os comandos rodaram em `backend-nest` com Node v24.16.0 e pnpm 10.30.3. Todos os passos avisam `Unsupported engine: wanted {"node":">=22 <23"}`.

| Passo | Resultado | Detalhe |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | verde | `Lockfile is up to date`. Scripts de build ignorados: `@firebase/util`, `@scarf/scarf`, `protobufjs` |
| `pnpm lint` | verde | — |
| `pnpm typecheck` | **vermelho** | `src/modules/acervo/infra/acervo-postgres.ts(31,22): error TS2339: Property 'dados' does not exist on type '{ erro: ErroAcesso; } \| { dados: any; }'` |
| `pnpm test` | **vermelho** | Falha no `pnpm build` interno, com o mesmo TS2339 |
| `pnpm build` | **vermelho** | Mesmo TS2339 |
| `node --test dist/test/*.test.js` | verde, com ressalva | O `tsc` gerou o `dist` mesmo com o erro, porque o `tsconfig.json` não define `noEmitOnError`. Resultado: 3 testes passaram e 1 foi pulado (`empresa.integration`, sem `TRACO_INTEGRATION_URL`/`TRACO_EMULATOR_URL`) |
| `docker build` | não executado | Pela saída do `tsc`, o `RUN pnpm build` do Dockerfile falharia |

## 4. Riscos encontrados agora

- **R1 (bloqueante): `backend-nest/` está fora do Git.** O `git status` mostra `?? backend-nest/`. Um worktree criado a partir da `develop` começa sem nenhuma parte da fundação, da identidade ou do acervo. O mesmo vale para `ci.yml` e `docker-compose.override.yml`, que estão modificados e não commitados.
- **R2 (bloqueante): typecheck vermelho.** O erro está em `backend-nest/src/modules/acervo/infra/acervo-postgres.ts:31`. A origem é o acoplamento: `acervo-postgres.ts:3-5` importa `EmpresaService` e `AcessoPostgres` de dentro de `empresa/`. Quando o formato de retorno de `autorizar` mudou, o acervo quebrou.
- **R3 (isolamento, não verificado em execução no acervo).** O código parece correto: toda consulta do acervo filtra `empresa_id = $1` além do RLS, e o contexto usa `set_config(..., true)` depois do `BEGIN` (`postgres.service.ts:41`). Porém nenhum teste exercita acesso cruzado nas 13 rotas de acervo, e o teste com `DB_POOL_MAX=1` não rodou nesta auditoria.
- **R4 (concorrência).** Em `backend-nest/src/modules/empresa/application/empresa.service.ts:67` e `:74`, a chamada ao Firebase (`obterOuCriar`) acontece dentro da transação que mantém `FOR UPDATE` na empresa. Com o pool padrão de 5 conexões (`config.ts:66`), convites lentos prendem conexões e o lock.
- **R5 (latência).** `postgres.service.ts:42` roda `assertReady` (três subconsultas de catálogo) em toda transação, e cada requisição autenticada abre duas transações. O impacto não foi medido contra o p50 do legado.
- **R6 (contrato divergente).** `backend-nest/src/infra/http/http.ts:45-48` só gera `missing`, `string_type` e `value_error`, sem `ctx`. O front lê `ctx.max_length` em `frontend/lib/servico.ts:266-272`. Isso quebra quando as escritas de orçamento migrarem.
- **R7 (contrato divergente).** O OpenAPI do acervo tem tags duplicadas ou erradas, não documenta os status de erro e omite o parâmetro `fonte` em `/obras/{obra_id}/orcamento` (`acervo.controller.ts`, método `planilha`).
- **R8 (contrato, não verificado).** `orcamentos-postgres.ts:75` usa `criado_em::date` com o fuso da sessão, e o pool não fixa `TimeZone` (`postgres.service.ts:11`).
- **R9 (contrato, não verificado).** `historico-postgres.ts:15`, `:73` e `:97` devolvem `id` como `double precision`, enquanto o legado declara `int`. O JSON só é igual para valores abaixo de 2^53.
- **R10 (organização).**
  - O steering dá `arquivos` ao traco-dados, e `docs/PLANO-AGENTES-MIGRACAO-NEST.md` dá `arquivos/` a "Arquivos e filas".
  - Nenhum dono cobre `src/modules/health/`, `src/check-integrations.ts`, `Dockerfile`, `tsconfig.json`, `eslint.config.mjs` e `pnpm-lock.yaml`.
  - Cada módulo novo precisa de uma linha em `src/app.module.ts`, que pertence ao traco-fundacao.
- **R11 (Git).** O GitHub não tem nenhuma proteção (`rulesets` = `[]`, `protected: false`), então a fila serial e o check "CI ok" não são impostos.
- **Não verificado (exige subir o servidor com body-parser):** o formato de erro do NestJS para JSON inválido (o FastAPI devolve 422 `json_invalid`) e para rota inexistente ("Cannot GET" contra "Not Found").

## 5. Primeiro lote proposto

Três decisões ficam com o Maestro e a pessoa antes do despacho:

- **D1: como levar o código existente para a `develop`.** Recomendo um PR de bootstrap único com a árvore atual mais a correção de R2. Dividir por pasta gera estados intermediários que não compilam, porque `app.module.ts` e `test/contract.test.ts` dependem de empresa e acervo.
- **D2:** quem é dono de `health/`, dos arquivos de configuração e de `arquivos/`.
- **D3:** se o dono de um módulo pode acrescentar a própria linha de import em `app.module.ts`.

| # | Agente | Título | Etapa | Depende de | Critério de aceite |
| --- | --- | --- | --- | --- | --- |
| L1-0 | traco-dados | `fix(backend-nest): corrige tipo do resultado autorizado no acervo` | 3.1 | D1 | `pnpm typecheck` e `pnpm build` verdes. Sem mudança de comportamento |
| L1-1 | traco-fundacao | `chore(backend-nest): versiona a fundação NestJS, CI e perfil nest do compose` (bootstrap, se D1 for aprovada) | 1.1, 1.2, 0.4 | L1-0 | PR para `develop` com o job `NestJS · lint, tipos, contrato e imagem` verde e `docker build .` verde |
| L1-2 | traco-fundacao | `fix(backend-nest): 422 com type e ctx no formato do Pydantic` | 1.3 | L1-1 | `missing`, `string_too_long` com `ctx.max_length`, `int_parsing` e JSON inválido iguais ao legado, com testes de unidade ao lado de `http.ts` |
| L1-3 | traco-fundacao | `ci: ativa rulesets de develop e main` (executa `scripts/setup-github.sh` só se a pessoa autorizar, porque o script é do traco-infra) | 0.4 | L1-1 e D2 | `gh api repos/RafaelProfMgz/traco-time/rulesets` não vazio, com "CI ok" exigido |
| L1-4 | traco-identidade | `refactor(backend-nest): convite consulta o Firebase fora do lock` | 2.3 | L1-1 | Testes de unidade com portas falsas: o lock só começa depois de `obterOuCriar`, as vagas continuam exatas com convites simultâneos e um reenvio após falha no Postgres reaproveita a conta |
| L1-5 | traco-identidade | `test(backend-nest): unidade de autorizar` | 2.2, 2.4 | L1-1 | Cobre zero, uma e várias empresas, cabeçalho de outra empresa, vínculo inativo e permissão removida, cada um com o status e o `detail` do legado e com registro em `log_acesso` |
| L1-6 | traco-paridade | `test(backend-nest): fixtures traco-legado-v1 e ranking congelado` | 0.2, 4.5 | — | `docs/api/fixtures/` versionada e fictícia, com as 12 candidatas e o resultado `A00→A07`, notas `100…24` |
| L1-7 | traco-paridade | `test(backend-nest): diff semântico de OpenAPI para todas as operações implementadas` | 1.3 | L1-1 | O teste falha hoje nas 13 rotas de acervo, com a lista de R7 |
| L1-8 | traco-ranking | `feat(similaridade): serviço FastAPI privado com POST /v1/ranquear` | 4.1, 4.2 | L1-6 | `services/similaridade/` com dependências travadas, sem credenciais de PostgreSQL, Firebase ou S3. A fixture de L1-6 reproduz a ordem e as notas. Ausência vira `null`. Até 8 resultados |
| L1-9 | traco-integrador | Primeira suíte completa com Compose descartável (`-p traco-migracao`, `DB_POOL_MAX=1` e pool padrão) | 2.4 | L1-1 | `empresa.integration.test.ts` executado de fato, sem ser pulado, nas duas configurações de pool |

Os PRs abertos hoje no GitHub (#35, #23 e #22) não tocam no NestJS. Ficam para o lote 2, depois do merge do lote 1:
- traco-dados: corrigir R7, R8 e R9 no acervo e depois `/precos`.
- traco-paridade: testes de acesso cruzado no acervo.
- traco-busca: começar a etapa 3.3.
