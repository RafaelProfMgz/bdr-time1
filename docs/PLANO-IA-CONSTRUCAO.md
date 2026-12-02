# Plano: IA especialista em construção

Objetivo: o assistente de planejamento (`backend/src/modules/planejamento/`) passa a ajudar o orçamentista
com o saber de um orçamentista experiente, sem inventar número.

## Princípios

1. **Sem treino de modelo.** O modelo continua no Bedrock. O saber vem de fontes consultadas por
   ferramenta e de conhecimento de obra carregado no prompt.
2. **Conta é código.** Quantitativo, BDI, soma e conversão de unidade são feitos por função testada.
   O modelo escolhe a ferramenta e os parâmetros, nunca faz a conta.
3. **Ordem das fontes:** base da empresa, depois SINAPI, depois estimativa marcada. Se a base tem o
   dado, ele vence.
4. **Todo número diz de onde veio:** obra da base, SINAPI (UF, mês e regime) ou **(estimativa)**.
5. **Preço só com `preco:ver`.** Sem a permissão, as ferramentas de preço não são oferecidas.
6. **Isolamento:** dado da empresa continua sob `empresa_id` e RLS. A tabela SINAPI é pública e
   igual para todas as empresas, e só pode ser lida pelo papel de runtime.
7. **Repositório público:** fixtures e testes usam linhas fictícias no formato do SINAPI.
8. **Sem serviço novo nem custo novo de AWS.** SINAPI fica no Postgres que já existe.

## Fases

| Fase | Entrega | Dono | Estado |
| --- | --- | --- | --- |
| 1 | Base SINAPI: tabelas, importação e leitura | traco-dados | a fazer |
| 2 | Ferramentas de cálculo e lista de itens faltantes | traco-planejar | a fazer |
| 2b | Ferramenta `consultar_sinapi` ligada à fase 1 | traco-planejar | depois da 1 |
| 5 | Gabarito e escolha do modelo | traco-paridade | logo depois da 2b |
| 3 | Saber por tipo de obra, carregado sob demanda | traco-planejar | depois da 5 |
| 4 | Preço no texto da IA com fonte, sob `preco:ver` | traco-planejar | depois da 3 |

O gabarito vem antes das fases 3 e 4. Ele mede se o modelo dá conta das ferramentas antes de a IA
ganhar mais saber e mais poder.

### Fase 1: base SINAPI

O SINAPI (Caixa) sai todo mês, por UF, em dois regimes: desonerado e não desonerado. Traz insumos
(código, descrição, unidade, preço) e composições (código, descrição, unidade, custo e a lista de
itens com coeficiente).

- **Migração Prisma** com as tabelas `sinapi_referencia` (UF, mês, regime, data da importação),
  `sinapi_insumo`, `sinapi_composicao` e `sinapi_composicao_item` (composição, insumo ou
  composição filha, coeficiente). Decimais com escala fixa, `null` para ausência.
  Sem `empresa_id`: dado público. Papel de runtime só com `SELECT`.
- **Comando de importação** (`backend/src/comandos/importar-sinapi.ts`): lê a planilha oficial
  (XLSX) de uma UF, mês e regime e grava numa transação. Reimportar o mesmo trio substitui o
  anterior. Linha com preço vazio fica com `null`. Coluna que não bate com o layout esperado
  aborta a importação, sem adivinhar.
- **Leitura pública** exportada pelo módulo dono: buscar insumo ou composição por texto, código,
  UF, mês e regime; abrir uma composição com seus itens. Busca por texto em `pg` com
  `unaccent` e trigram, sem Meilisearch nesta fase.
- **Quem roda:** o comando roda local em banco descartável. Em homologação e produção, quem roda
  a migração e a importação é o usuário.
- **Testes:** layout fictício em `backend/src/comandos/sinapi/` com poucas linhas, cobrindo preço
  vazio, coluna trocada, reimportação e composição com composição filha.

### Fase 2: ferramentas de cálculo

Funções puras em `domain/`, com testes, expostas ao modelo como ferramentas:

| Ferramenta | Entrada | Saída |
| --- | --- | --- |
| `calcular_quantitativo` | tipo (área, volume, perímetro, aço por taxa, forma), medidas | quantidade com unidade e a fórmula usada |
| `aplicar_bdi` | custo direto, parcelas do BDI (AC, S, R, G, DF, L, I) | BDI em % e preço de venda, pela fórmula do TCU |
| `converter_unidade` | valor, de, para | valor convertido; recusa par sem regra (ex.: saco para m³) |
| `itens_faltantes` | tipologia e itens já levantados | itens que costumam faltar para aquela tipologia |

- Valores vão e voltam como string decimal; a conta usa decimal, nunca `number` de ponto flutuante.
- `aplicar_bdi` só é oferecida com `preco:ver`.
- `itens_faltantes` usa uma lista fixa por tipologia em `domain/`, começando pelas do agronegócio
  já citadas no prompt (armazém graneleiro, UBG, silo, galpão, moega, tombador, secador).
- Entram no mesmo limite de 5 chamadas por pergunta.

### Fase 2b: `consultar_sinapi`

Liga a leitura pública da fase 1 ao assistente. Parâmetros: descrição ou código, UF (padrão: a da
obra), mês (padrão: o mais recente importado) e regime. Devolve o preço com UF, mês e regime. Só
com `preco:ver`. Se não houver referência importada para a UF, diz isso, sem trocar de UF calado.

### Fase 3: saber por tipo de obra

Um texto curto por tipologia (etapas, itens que pesam, erros comuns, perguntas a fazer ao cliente),
carregado só quando a obra é daquele tipo. O prompt fixo fica pequeno.

### Fase 4: preço no texto

Com `preco:ver`, a IA pode montar uma estimativa de custo somando só valores devolvidos pelas
ferramentas, com a fonte de cada linha. A tela mostra que SINAPI é preço de referência, não de
mercado.

### Fase 5: gabarito e escolha do modelo

De 30 a 50 perguntas fictícias com a resposta esperada (ferramenta chamada, fonte citada, número
certo). Roda local a cada mudança no prompt, nas ferramentas ou no modelo.

- Cada pergunta marca: ferramenta certa, parâmetros certos, fonte citada, número igual ao devolvido
  pela ferramenta e nenhum preço sem `preco:ver`.
- O mesmo gabarito roda no modelo atual (`us.amazon.nova-2-lite-v1:0`) e no Claude Haiku 4.5.
  Fica o mais barato que passar no gabarito. O relatório traz acertos, tokens e custo por pergunta.
- A troca de modelo é só `BEDROCK_MODELO` e a permissão do IAM em `infra/`, feita pelo dono da infra.
- O gabarito chama o Bedrock de verdade e por isso não entra no CI. Quem roda é o usuário ou um
  agente com permissão dada por ele.

## Fora do escopo

- Texto de norma (NBR) e de tabelas pagas (TCPO). A IA só cita o nome da norma.
- Dimensionamento de estrutura, fundação ou instalações.
- Treino ou ajuste fino de modelo.
