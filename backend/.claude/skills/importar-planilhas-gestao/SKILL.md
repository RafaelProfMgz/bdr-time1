---
name: importar-planilhas-gestao
description: Importa as planilhas de gestão da empresa (Controle de Orçamentos, Banco de Dados GC, Dados GC, COP/Relatório R01, Materiais/Mão de Obra/Equipamentos, Quantitativos Globais, Históricos e Armazéns Graneleiros) para o banco e as leva à base consultável da IA, do Meilisearch e do sklearn, com aprovação em lote registrada. Use quando chegarem planilhas novas da empresa ou for preciso reimportar, promover ou aprovar esses dados.
---

# Importar planilhas de gestão

Os arquivos são confidenciais: leia só localmente, nunca commite, nunca envie a serviço externo.

## 1. Importar (tudo nasce `pendente`)

```bash
cd backend
uv run python -m app.importar_planilhas_gestao "<pasta>" --empresa-id <uuid> --ensaio  # confere
uv run python -m app.importar_planilhas_gestao "<pasta>" --empresa-id <uuid>
```

Lê pelo nome da aba, em qualquer `.xlsx/.xlsm/.xlsb` da pasta. **Toda linha não vazia de toda
aba** vai para `planilha_linha` (valores como na planilha, com documento/aba/linha), e as abas
conhecidas também viram tabelas: Controle Orçamentos, Banco de Dados GC, Dados GC, Relatório R01,
Orçamento / MC TOTAL / Custo Sienge (`orcamento_planilha_item`, com memorial de cálculo),
Materiais / Mão de Obra / Equipamentos / Verbas / Eletromecânica, Históricos e Armazéns.
O resumo lista as abas que ficaram só na forma bruta. Rodar de novo não duplica (cada registro
é único pela origem). Detalhes: docstrings de `app/importar_planilhas_gestao.py` e
`app/models/historico.py`.

## 2. Promover para a base consultável

```bash
uv run python -m app.historico_consulta promover --empresa-id <uuid>
```

- Campos de projeto da obra (`campo_extraido`), usados pelo ranking sklearn: largura/comprimento
  (Vão/Comp dos armazéns, só se todos os armazéns da obra têm Vão × Comp = Área), fundação
  (Tipo de Estaca), capacidade em t e área construída (Histórico Geral).
- Serviços de nível 4 do COP viram `item_planilha` (materiais, montador, Meilisearch, IA).
- Obra com valores diferentes entre armazéns não recebe o campo; zero não vira medida.

## 3. Aprovar em lote (revisão humana registrada)

Só depois que uma pessoa da empresa conferiu a aba. A aprovação fica em nome dela.

```bash
uv run python -m app.historico_consulta aprovar --empresa-id <uuid> --email <quem conferiu> \
  --aba "Armazéns Graneleiros" --ensaio      # mostra quantos registros mudam
uv run python -m app.historico_consulta aprovar --empresa-id <uuid> --email <quem conferiu> \
  --aba "Armazéns Graneleiros" [--arquivo "<nome exato>"]
```

Abas úteis: `Armazéns Graneleiros`, `Histórico Geral`, `Quantitativos Globais`,
`Histórico Concreto`, `Histórico Margens`, `Relatório R01`, `Banco de Dados GC`,
`Controle Orçamentos`, `Orçamento`, `MC TOTAL`, `Custo Sienge`, `Materiais`, `Mão de Obra`,
`Equipamentos e Fretes`, `Verbas em Geral`, `Eletromecânica`, `Dados GC`.
Só documentos da disciplina "Gestão" são afetados. A área aprovada preenche `obra.area_m2`
quando vazia.

## 4. Busca (Meilisearch)

Índice `<MEILI_INDEX>_historico` com todas as tabelas do histórico e as linhas brutas: só texto
(descrições, nomes, códigos), nunca valores em dinheiro. O `indexador-busca` indexa sozinho o que
mudou (`indexado_em` < `atualizado_em`), inclusive o status depois de uma aprovação. Para indexar
tudo de uma vez após uma importação grande (local: chave de escrita do container do indexador):

```bash
K=$(docker compose exec -T indexador-busca cat /run/traco-meili/meili_index_key)
cd backend && MEILI_URL=http://localhost:7700 MEILI_INDEX_KEY="$K" uv run python -m app.indexar_historico
```

Rota: `GET /busca/historico?q=...&tipo=...&obra_id=...` (projeto:ver). Por padrão só devolve o
que está aprovado/corrigido; `incluir_pendentes=true` (projeto:importar) mostra também o
pendente e as linhas brutas, para revisão.

## 5. O que muda depois de aprovar

- sklearn (`/planejamento/semelhantes`): as obras passam a ter largura, comprimento, fundação,
  capacidade e área para comparar. Fundação compara por palavras ("Hélice Contínua" =
  "Estaca hélice contínua").
- Meilisearch: os itens aprovados entram no índice pelo `indexador-busca` (gatilho em
  `item_planilha`), sem passo extra.
- IA (`/planejamento/assistente`): cada obra semelhante leva `historico_tecnico` com indicadores
  técnicos aprovados (aço kg, concreto m³, prazo, capacidade...) e armazéns, com origem. Nada
  em dinheiro vai para a IA (`INDICADORES_IA` em `app/services/historico.py`).

## Produção (hml)

Mesmo fluxo pelo túnel SSH descrito na skill `popular-dados-ficticios` (seção 3), depois do
deploy das migrações 0016 e 0017. Sempre `--ensaio` antes de gravar.
