# Base do painel comercial

Dados e cálculos importados de https://github.com/dudanespolo44-nesp/painel-comercial,
branch `main`, commit `ce1991fc301794def1aa570552a8fa0e4029d2fe`.

- `propostas.json`: snapshot da planilha Gestão Comercial, aba Controle Orçamentos.
- `propostas-detalhes.json`: identificador, obra e município, alinhados por índice com o primeiro arquivo.
- Os dois arquivos devem ser atualizados juntos. Esta integração não conecta a uma planilha ao vivo.
- Conversão: Aceito + Concluído divididos pelo total de propostas ganhas e perdidas; abertas ficam fora.

A apresentação foi adaptada para Next.js em `components/comercial`; os cálculos e
filtros ficam em `lib/comercial`. Login, sessão e backend do Traço foram mantidos.
