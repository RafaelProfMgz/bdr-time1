# Roteiro da demonstração

Fluxo: **importar → revisar → buscar → comparar → abrir fonte → exportar**, com as telas que existem hoje.
Usa só a empresa "Demo (dados fictícios)"; nenhum documento real da BDR aparece na apresentação.

## Preparação (antes da apresentação)

1. Suba o ambiente local (README, "Rodar localmente") ou use a homologação.
2. Entre no app uma vez com a conta que vai apresentar.
3. Em `backend/`, popule a empresa de demonstração com tudo pendente de revisão:
   `pnpm comando:popular-ficticio --recriar --email <seu-email>`.
   Sem `--simular-revisao`, para que a etapa de revisão tenha o que aprovar.
4. Separe dois arquivos fictícios para anexar no Planejar: um PDF com texto selecionável e uma planilha `.xlsx`.
5. Confira o microfone do navegador (a voz usa o Amazon Transcribe) e escolha a empresa Demo no seletor.

## Roteiro (cerca de 8 minutos)

| # | Etapa | Tela | O que fazer | O que mostrar |
|---|---|---|---|---|
| 1 | Importar | terminal e **Acervo → Obras** | Mostre o comando de importação (`comando:importar-obra` / `comando:importar-planilhas`) e abra a lista de obras | Obras, documentos e itens entram como `pendente`; nada vai para a busca sem revisão |
| 2 | Revisar | **Acervo → Revisão em lote** (`/revisao`) | Abra uma aba da fila, mostre as linhas com alerta (unidade desconhecida, valor fora da faixa) e a amostra; aprove a aba sem as linhas com alerta | A revisão humana decide o que vira referência; alertas não são aprovados sem justificativa |
| 3 | Buscar | **Planejar** (`/projetar`) | Descreva a obra por voz (botão de gravar) e anexe o PDF e a planilha fictícios; envie o pedido | O pedido vira texto, os anexos são lidos e as referências revisadas aparecem com o aviso de referência histórica |
| 4 | Comparar | **Acervo → Obras** → marcar 2 a 4 → **Comparar obras** (`/obras/comparar`) | Compare área, dimensões, capacidade e fundação | Campos ausentes aparecem como *não identificado*, nunca como zero |
| 5 | Abrir fonte | ficha da obra → aba **Arquivos** → **Abrir**; quadro de materiais com obra · arquivo · aba · linha | Abra o documento de origem de um valor | Todo valor leva ao arquivo, aba e linha (ou página) de onde saiu |
| 6 | Exportar | painel do **Planejar** → **Exportar XLSX** / **Exportar CSV** | Exporte as referências selecionadas | A planilha sai numa aba de importação, sem mexer nas fórmulas da planilha da BDR |
| 7 | Medir | **Acervo → Painel de métricas** (`/painel`) | Mostre cobertura de campos, consistência de unidades, acesso à fonte e revisados × pendentes | Antes × depois (tempo, arquivos abertos, etapas) mostra *não medido* até a medição real da etapa 6.3 |

## Slide: limitações e caminho de expansão

**O que o MVP não faz (ainda)**

- PDF digitalizado sem texto: é detectado e sinalizado, mas não lido. OCR fica para o pós-MVP.
- DWG e IFC: não são lidos; os quadros dos desenhos não entram no acervo.
- Uma tipologia: armazéns graneleiros (fundações e estrutura). Outras tipologias usam o mesmo fluxo com novos
  campos e sinônimos.
- Voz: o áudio gravado vai ao Amazon Transcribe no ritmo real da fala, então 1 minuto de gravação leva cerca de
  1 minuto para virar texto.
- `.xlsb`: os valores são lidos, mas o formato binário não informa quais células são datas; elas chegam como
  número serial.
- Antes × depois: o painel já mede a qualidade do acervo; o ganho de tempo depende da medição com usuários reais.

**Caminho de expansão**

1. Silos, barracões, usinas e instalações industriais (mesmo importador, novos campos).
2. OCR para PDFs digitalizados.
3. Leitura de DWG/IFC e dos quadros de desenho.
4. Sincronização com as pastas do servidor e o SharePoint.
5. Biblioteca de composições reutilizáveis e integração com a planilha via macro.
