# Plano: seed, indexação e semelhança com scikit-learn

Pedido: um comando de seed que indexa tudo no Meilisearch ao final; orçamento salvo já indexado;
testar a busca relacional no front; e trocar o ranking do front por scikit-learn no backend,
no fluxo **front → backend → Meilisearch (pré-filtro, só ids) → scikit-learn → backend → front**.

Cada fase termina com testes. A próxima só começa depois que a anterior foi conferida.

| Fase | Entrega | Status |
|---|---|---|
| 1 | Comando de seed + indexação completa | concluída (aguardando conferência) |
| 2 | Índices de obras e orçamentos; orçamento salvo é indexado | concluída (aguardando conferência) |
| 3 | Teste da busca relacional no front (Playwright) | pendente |
| 4 | Semelhança com scikit-learn no backend | concluída (aguardando conferência) |
| 5 | Front usando o ranking do backend + teste de ponta a ponta | em andamento (falta o Playwright) |

## Implementação após a migração — 01/12/2026

Os resultados de novembro abaixo são históricos e não comprovam a execução da versão NestJS. Hoje `scripts/seed.sh` executa Prisma, `backend/src/comandos/importar-obra.ts` e o indexador Node com `--uma-vez --reindexar`; consulte o próprio script para os argumentos atuais. `indexador/` cobre os índices, e a API NestJS chama `workers/similaridade/` para o ranking privado. No ECS o indexador é agendado, portanto o tempo histórico de 1,9 s não é uma garantia atual.

Continuam pendentes a conferência integrada de seed/indexação após a migração e o Playwright das fases 3 e 5; a suíte já está configurada (`test:e2e` em `frontend/package.json`, `frontend/playwright.config.ts` e `frontend/e2e/`), faltam os testes dessas fases. O código implementado não confirma dados carregados, latência ou deploy em homologação. Nenhum teste foi executado nesta atualização documental.

## Fase 1: comando de seed e indexação completa

- `scripts/seed.sh "<pasta da obra>" [--cliente X] [--email Y]`:
  1. aplica as migrações (`alembic upgrade head`);
  2. roda o seed da BDR (`app.popular_bdr`: importação, propostas, textos, acesso);
  3. roda `app.indexar_tudo` dentro do container `indexador-busca` (só ele tem a chave de
     escrita do Meilisearch) e espera terminar.
- `app/indexar_tudo.py`: prepara os índices, marca tudo para reindexar (itens revisados e
  textos dos documentos) e processa os lotes até zerar, mostrando o total de cada índice.
- Testes: unitário da marcação e execução real do comando, conferindo as contagens no Meilisearch.

**Resultado (28/11/2026):** `scripts/seed.sh` rodou de ponta a ponta em ~4 min: 310 itens
revisados e 963 documentos com texto reindexados; buscas de itens e de textos respondendo pela
API depois da reconstrução. Teste `tests/test_indexar_tudo.py` (93 testes no backend).

## Fase 2: índices de obras e orçamentos

- Índices `<índice>_obras` (nome, tipologia, cidade, UF, código) e `<índice>_orcamentos`
  (código, título, pedido, descrição dos itens, status), filtráveis por empresa.
- Colunas `obra.indexado_em` e `orcamento.indexado_em`: o indexador pega o que mudou depois da
  última indexação. Salvar um orçamento (`POST /orcamentos`) o deixa pendente e o indexador o
  indexa em ~2 s. A API continua só com a chave de busca.
- `indexar_tudo` passa a cobrir os dois índices.
- Testes: criar orçamento pela API e achá-lo no índice.
- Busca: `GET /busca/orcamentos?q=` (código, título, pedido, itens e obras de referência).

**Resultado (28/11/2026):** orçamento salvo por `POST /orcamentos` achado em
`GET /busca/orcamentos` em 1,9 s; busca pelos itens do orçamento funcionando; isolamento entre
empresas conferido. `indexar_tudo` reconstruiu os 4 índices (310 itens, 963 documentos com
texto, 26 obras, 55 orçamentos). 94 testes no backend.

## Fase 3: teste da busca relacional no front

- Playwright no Planejar (empresa com dados revisados): pedido → obras semelhantes → quadro de
  materiais → salvar orçamento → orçamento aparece na lista. Também a busca de textos.

## Fase 4: semelhança com scikit-learn

- `POST /planejamento/semelhantes` recebe as chaves do pedido (tipologia, medidas, UF, fundação).
- Meilisearch pré-filtra no índice de obras (empresa + tipologia) e devolve só os ids.
- O backend carrega as obras (campos revisados) e o scikit-learn calcula:
  `StandardScaler` ajustado nos candidatos, pesos por campo e `nan_euclidean_distances`, que
  ignora campos vazios sem imputar lacunas (mesmo desenho do antigo `lib/ranking.ts`).
- Resposta: obras ranqueadas com similaridade (0–100), campos comparados e ausentes, e a matriz
  de similaridade entre as obras retornadas.
- Testes: mesmo resultado do ranking atual do front para os mesmos dados.

**Resultado (29/11/2026):** `POST /planejamento/semelhantes` (permissão `obra:ver`) em
`semelhanca.py`, com o scikit-learn na mesma imagem do backend (hoje em `workers/similaridade/`). Ajustes em relação
ao desenho acima:
- Fluxo: Meilisearch (`<índice>_obras`, filtro empresa + tipologia, devolve só `id`) →
  Postgres com RLS confere empresa e tipologia e traz os campos revisados → scikit-learn
  ranqueia. Meilisearch fora do ar dá 503.
- Os pesos entram repetindo colunas no `nan_euclidean_distances` (peso × 2 colunas), para manter
  o ajuste por campos presentes ponderado pelo peso, como no front.
- A matriz de similaridade entre as obras retornadas ficou de fora (o front não usa).
Teste comparando com uma tradução literal do `lib/ranking.ts` em 30 acervos sorteados, mais a
rota no Postgres (só campos revisados, isolamento entre empresas, 422). 128 testes no backend.

## Fase 5: front usando o backend

- `lib/servico.ts` chama o endpoint em vez de ranquear no navegador.

**Andamento (29/11/2026):** o Planejar chama `POST /planejamento/semelhantes` e o
`lib/ranking.ts` foi removido; o front não baixa mais o acervo inteiro para ranquear. Typecheck,
lint e build ok. O Playwright não estava instalado no front nesta data (hoje há `test:e2e`, `frontend/playwright.config.ts` e `frontend/e2e/`): o teste de ponta a ponta fica
junto com a Fase 3. Teste local rodando o próprio `lib/servico.ts` no Node contra a API: o
pedido digitado vira chaves no front, a API consulta o índice de obras (só ids) e devolve as obras
ranqueadas com os itens carregados.
- Playwright de ponta a ponta no Planejar.

## Regras que valem em todas as fases

- Campo ausente nunca vira valor (sem média, zero ou estimativa).
- Só dados revisados entram no ranking e na busca de itens.
- Nenhum dado da BDR no código, nos testes ou nas fixtures.
