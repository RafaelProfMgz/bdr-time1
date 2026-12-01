# Importação da tabela de preços

Tela **Tabela de preços** (`/precos`) > **Importar tabela de preços**. API em `/precos/importacoes` (contrato em `docs/api/openapi.json`).
Exige `insumo:gerenciar` **e** `preco:ver` em todas as etapas.

## Tipos

| Tipo (`modo`) | Destino | Campos obrigatórios |
|---|---|---|
| Referência histórica (`referencia`) | `custo_insumo_referencia`, aprovado, com a origem do lote | descrição, unidade, preço unitário, categoria |
| Preços de fornecedor (`fornecedor`) | `insumo_fornecedor`, uma vigência por linha | insumo (código do catálogo ou insumo novo aprovado), unidade, preço unitário, fornecedor, vigência |

Cada tipo tem um modelo CSV (UTF-8 com BOM, `;`) com os cabeçalhos: botão **Baixar modelo**.

## Arquivo

CSV em UTF-8 (com ou sem BOM, vírgula ou ponto e vírgula), XLSX ou XLSM, até 10 MiB e 5.000 linhas de dados. Macros, fórmulas e vínculos
não são executados: vale o valor gravado na célula. Para Excel, escolha a aba e a linha do cabeçalho.

## Leitura dos valores

- **Convenção decimal:** escolhida pelo revisor no lote (`1.234,56` ou `1,234.56`). Sem convenção, só inteiros são lidos. Um valor que só
  tem separador de milhar (`1.234`) é ambíguo: fica pendente até ser conferido. Valor fora da convenção é erro; nada é adivinhado.
- **Precisão:** até 4 casas decimais e 14 dígitos inteiros no histórico (12 no fornecedor). Excesso é erro, sem arredondar.
- **Zero:** permanece zero e fica pendente até ser conferido. **Vazio**, fórmula sem resultado ou erro de célula: o preço fica ausente e a
  linha não pode ser confirmada.
- **Moeda:** só reais. O lote só é confirmado depois de marcar "Os valores estão em reais (BRL)". Valor com `US$`, `€` etc., ou coluna de
  moeda diferente de BRL, é erro.
- **Unidade:** obrigatória. No modo fornecedor deve ser a do insumo (sem diferença de maiúsculas, acentos e pontos); caixa não é convertida
  em unidade.
- **Categoria:** cada valor da planilha é associado a uma categoria do destino e confirmado. O histórico aceita material, mão de obra,
  equipamento, verba e eletromecânica; insumos novos aceitam material, equipamento e serviço.
- **Insumo:** localizado pelo código. Sem código ou código fora do catálogo, a linha pede a aprovação de um insumo novo (com descrição,
  unidade e categoria). Nenhum insumo é associado por semelhança de descrição.
- **Fornecedor:** o do lote, ou o da linha identificado pelo CNPJ cadastrado. Nome sem CNPJ cadastrado pede associação explícita; fornecedor
  novo entra pela importação de fornecedores.
- **Vigência:** da coluna (data, `DD/MM/AAAA` ou `AAAA-MM-DD`) ou a data informada para o lote. A data de hoje nunca é usada.

## Duplicados e histórico

- Mesmo insumo, fornecedor e vigência repetidos no arquivo: erro na segunda linha.
- Já cadastrado com o mesmo preço: a linha é ignorada.
- Já cadastrado com outro preço: escolha **manter** o atual ou **substituir** com justificativa (antes, depois e justificativa vão para a
  auditoria). Se o preço mudar depois da escolha, a confirmação pede a revisão de novo.
- Vigência anterior à mais recente entra no histórico e não vira o preço atual.

## Confirmação

Revalida tudo no servidor e grava numa transação. Qualquer conflito (outra pessoa gravou a mesma vigência ou o mesmo código de insumo)
desfaz o lote inteiro e volta como pendência por linha. Reenviar o arquivo com o mesmo tipo, leitura e mapeamento devolve o mesmo lote;
confirmar de novo devolve o mesmo resultado. A importação não recalcula orçamentos, não movimenta estoque e não altera o custo de referência
do insumo.
