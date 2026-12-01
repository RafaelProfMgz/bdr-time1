# Modelo de dados

Implementação em `backend/prisma/migrations/` (SQL) e `backend/prisma/schema.prisma` (espelho). A parte de acesso (empresa, usuário, grupos, permissões, logs) segue a especificação de [migrations/README.md](migrations/README.md).

## Regras do modelo

- **Multiempresa:** toda tabela de negócio tem `empresa_id NOT NULL` com FK para `empresa` (`ON DELETE CASCADE`). Só `plano`, `usuario`, `permissao` e `grupo_permissao` são globais. Um teste (`tests/test_modelagem.py`) barra tabela nova sem `empresa_id`.
- **Referência só dentro da empresa:** toda FK entre tabelas de empresa também é composta, `(empresa_id, x_id)` → `(empresa_id, id)`. O banco recusa, por exemplo, uma obra da empresa A ligada a um cliente da empresa B, mesmo para quem ignora o RLS.
- **Chaves:** `uuid` nas tabelas novas. `obra` e `documento` mantêm `integer` (já existiam e o worker as usa). Tabelas de alto volume (`item_planilha`, `campo_extraido`, `estoque_movimento`, logs) usam `bigint identity`.
- **Ausência é explícita:** área, custo, quantidade e valor extraído são `NULL` quando não constam no documento. Nunca zero nem estimativa.
- **Origem:** `item_planilha` guarda arquivo, aba e linha (`UNIQUE`); `campo_extraido` guarda página, trecho e confiança. `orcamento_item_origem` liga cada item do orçamento às linhas de planilha de onde veio.
- **Revisão humana:** `item_planilha` e `campo_extraido` nascem `pendente`. Orçamento só sai de `rascunho` com `validado_por` preenchido (CHECK).
- **Preço:** colunas de custo e preço (`custo_unitario`, `custo_total`, `custo_referencia`, `preco`, `custo_hora`, `total`) só devem ser devolvidas pela API a quem tem `preco:ver`. O grupo `engenheiro` não tem.
- **Estados e tipos** são `varchar` com `CHECK`, não enums do Postgres: trocar um valor é uma migração simples.
- **Logs** só recebem `INSERT` e não têm FK, para sobreviver à exclusão de usuário e empresa.
- **Dados pessoais (LGPD):** `funcionario.cpf` e `cliente.documento` não podem ir para logs nem para `log_auditoria.dados_*`.

## Tabelas

| Área | Tabelas |
|---|---|
| Acesso | `plano`, `empresa`, `usuario`, `grupo`, `permissao`, `grupo_permissao`, `membro` |
| Logs | `log_acesso`, `log_auditoria` |
| Pessoas | `cliente`, `fornecedor`, `cargo`, `funcionario` |
| Obras e extração | `obra`, `obra_funcionario`, `documento`, `item_planilha`, `campo_extraido` |
| Insumos e estoque | `insumo`, `insumo_fornecedor`, `deposito`, `estoque_saldo`, `estoque_movimento` |
| Orçamentos | `orcamento`, `orcamento_item`, `orcamento_referencia`, `orcamento_item_origem` |
| Importação de planilhas | `importacao_lote`, `importacao_linha` |

Cargo (`cargo`) é a função do funcionário na obra, com custo/hora padrão. Permissão de acesso ao sistema é outra coisa: vem do `grupo` do `membro`.

```mermaid
erDiagram
    plano ||--o{ empresa : assina
    empresa ||--o{ membro : tem
    usuario ||--o{ membro : participa
    grupo ||--o{ membro : define
    grupo }o--o{ permissao : "grupo_permissao"

    empresa ||--o{ cliente : ""
    empresa ||--o{ fornecedor : ""
    empresa ||--o{ cargo : ""
    cargo ||--o{ funcionario : ocupa
    usuario |o--o| funcionario : "login opcional"

    cliente |o--o{ obra : contrata
    obra ||--o{ documento : tem
    documento ||--o{ item_planilha : "aba e linha"
    documento ||--o{ campo_extraido : "página e trecho"
    obra ||--o{ obra_funcionario : aloca
    funcionario ||--o{ obra_funcionario : "é alocado"

    insumo |o--o{ item_planilha : "normalizado em"
    insumo ||--o{ insumo_fornecedor : "preço em"
    fornecedor ||--o{ insumo_fornecedor : vende
    deposito ||--o{ estoque_saldo : guarda
    insumo ||--o{ estoque_saldo : ""
    deposito ||--o{ estoque_movimento : ""
    insumo ||--o{ estoque_movimento : ""
    obra |o--o{ deposito : "canteiro"

    cliente |o--o{ orcamento : recebe
    orcamento ||--o{ orcamento_item : tem
    orcamento ||--o{ orcamento_referencia : "usa obras"
    obra ||--o{ orcamento_referencia : ""
    orcamento_item ||--o{ orcamento_item_origem : "veio de"
    item_planilha ||--o{ orcamento_item_origem : ""
    insumo |o--o{ orcamento_item : ""
    cargo |o--o{ orcamento_item : "mão de obra"
```

## Estoque

`estoque_movimento` é o livro-razão (quantidade com sinal: entrada > 0, saída < 0, ajuste ≠ 0, garantido por CHECK). `estoque_saldo` guarda o saldo atual por depósito e insumo, atualizado pela aplicação **na mesma transação** do movimento. O saldo nunca fica negativo (CHECK).

## Importação de planilhas

`importacao_lote` guarda o arquivo enviado (bytes e SHA-256 calculado no servidor), a leitura (aba, linha do cabeçalho, separador do CSV), o mapeamento das colunas, quem enviou e quem confirmou. `importacao_linha` guarda, por linha da planilha, as células originais dos campos mapeados, as edições feitas na prévia, a exclusão e a escolha entre ignorar ou atualizar um duplicado. As linhas ficam fora do cadastro até a confirmação, que grava tudo numa transação e marca em cada linha o resultado e o registro criado ou atualizado. A chave `(empresa_id, tipo, chave)` é única: o mesmo arquivo com a mesma leitura e o mesmo mapeamento devolve o lote que já existe. `tipo` separa as importações: `fornecedor`, `preco_referencia` e `preco_fornecedor`. O mesmo arquivo (mesmo SHA-256 na empresa) é guardado uma vez: os lotes seguintes ficam com `arquivo` nulo.

`importacao_lote.parametros` guarda as escolhas do revisor para o lote (convenção decimal, confirmação de que a tabela está em BRL, fornecedor e vigência do lote, associação das categorias). `importacao_linha.decisoes` guarda as da linha (conferência de zero ou valor ambíguo, insumo associado ou aprovado como novo, fornecedor da linha, justificativa de substituição).

Na importação de preços, cada linha confirmada do histórico vira um `custo_insumo_referencia` aprovado com `importacao_lote_id` e `linha` (a origem é o documento **ou** o lote, nunca os dois). Na tabela de fornecedor, cada linha vira um `insumo_fornecedor` novo por vigência: a vigência anterior continua no histórico, o mesmo preço na mesma vigência é ignorado e um preço diferente só substitui o atual com justificativa registrada em `log_auditoria`. A importação nunca altera `insumo.custo_referencia` nem orçamentos.

Uso da tela e regras de leitura dos valores: `docs/importacao-precos.md`.

## Permissões

`0003_seed_acesso` carrega 3 planos, 3 grupos (`admin`, `comercial`, `engenheiro`) e 22 permissões no formato `recurso:acao`. O `admin` recebe todas; `comercial` e `engenheiro` recebem 12 cada. Só o `comercial` tem `preco:ver`. Para mudar o que um grupo pode fazer, altere `grupo_permissao`, sem mexer no código.

## Migrações

| Revisão | Conteúdo |
|---|---|
| `0001` | `obra` e `documento` (já existia) |
| `0002` | As 25 tabelas novas, `empresa_id` e novos campos em `obra` e `documento` |
| `0003` | Dados iniciais de acesso (idempotente) |
| `0004` | Row Level Security por empresa e usuário do app (`DB_APP_USER`) |
| `0005` | FKs compostas `(empresa_id, id)`: referência só dentro da mesma empresa |

`0002` recusa rodar se `obra` ou `documento` já tiver linhas, porque `empresa_id` passa a ser `NOT NULL`. Nesse caso, crie a empresa e faça o backfill antes.

## Fora desta etapa

- Row Level Security no Postgres (quando houver mais de uma empresa real).
- Tabela `convite` e partição mensal dos logs.
- Tabela `indicador` do planejamento (estatísticas por material são calculadas na consulta).
- Rotas, services e front. O trabalho anterior está guardado em `git stash`.
