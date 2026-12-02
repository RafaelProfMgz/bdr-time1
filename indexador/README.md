# Indexador do Meilisearch

Aplicação Node/TypeScript independente da API. Lê o PostgreSQL com o papel `traco_indexador` e grava nos índices do Meilisearch com a chave de escrita. Só depende de `pg` e do `fetch` nativo.

## Execução

```
node dist/main.js --uma-vez                # processa o que está pendente e sai (tarefa agendada)
node dist/main.js --intervalo 5            # processa, espera 5 s e repete (Compose)
node dist/main.js --uma-vez --reindexar    # refaz todos os índices do zero
```

`SIGTERM` e `SIGINT` terminam o lote em andamento e saem. Um segundo sinal sai na hora. A trava `pg_try_advisory_lock(761131915)` garante uma instância por vez: com `--uma-vez`, quem não obtém a trava sai com 0 sem indexar; com `--intervalo`, tenta de novo no intervalo seguinte. Falha do Postgres ou do Meilisearch sai com 1 em `--uma-vez` e adia o ciclo em `--intervalo`. Configuração inválida sai com 2.

## Ambiente

| Variável | Descrição |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | Banco (porta padrão 5432). |
| `DB_USER`, `DB_PASSWORD` | Papel `traco_indexador` (migração `2_papel_indexador`). Não use o dono do banco nem o papel de runtime da API. |
| `MEILI_URL` | URL `http(s)` do Meilisearch, sem usuário e senha. |
| `MEILI_INDEX_KEY` | Chave de escrita. Se ausente, lê `/run/traco-meili/meili_index_key`. |
| `MEILI_INDEX` | Prefixo dos índices ativos (padrão `traco_itens`). |
| `MEILI_TIMEOUT_MS` | Prazo de cada chamada ao Meilisearch (padrão 5000). |
| `INDEXADOR_PREFIXO` | Prefixo de homologação. Diferente de `MEILI_INDEX`, reconstrói índices separados sem tocar nos marcadores. Só com `--uma-vez`. |

## Desenvolvimento

```
pnpm install && pnpm lint && pnpm typecheck && pnpm test
```

O teste de integração roda contra o Postgres e o Meilisearch do Compose e fica ignorado sem `TRACO_POSTGRES_HOST` e `TRACO_INDEXACAO_MEILI_URL` (mais `TRACO_POSTGRES_PORT`, `_USER`, `_PASSWORD`, `_DB` do dono, `TRACO_INDEXADOR_USER` e `_PASSWORD` do papel do indexador e `TRACO_INDEXACAO_MEILI_KEY`, a chave mestra). Ele compara a contagem por empresa no Meilisearch com a do banco, exercita a trava e confere que o papel do indexador não altera dados de negócio.

## Papel no banco

`traco_indexador` não é superuser, não tem `BYPASSRLS` nem é dono das tabelas. Enxerga todas as empresas por políticas de RLS próprias (`TO traco_indexador`), somadas às de isolamento por empresa: o índice é um só para todas e cada documento leva o `empresa_id`, que a API usa no filtro da busca. Pode ler as tabelas que vão para os índices e gravar só os marcadores: `indexado_em` (obras, orçamentos e histórico), `documento.texto_indexado` e a fila `item_busca_pendente`. A trava de instância é `pg_try_advisory_lock` e não precisa de permissão. Tabela nova num índice exige `GRANT` e política na mesma migração que a cria.
