# Protótipo da nova UI

Protótipo navegável das telas do TRAÇO na direção "guiada". É um arquivo HTML só, sem build e sem dependência do app. Não é código de produção.

## Como abrir

Abra `index.html` no navegador. O menu da esquerda troca de tela. Embaixo dele dá para ligar o tema escuro, reduzir o movimento e ver as notas de design de cada tela.

## O que tem

| Grupo | Telas |
|---|---|
| Páginas públicas | Página inicial, Entrar, Criar conta (5 etapas), Termos de uso, Instalar o app (QR), Página não encontrada (404) |
| Estados | Carregando o app, Carregando uma tela, Entre para continuar (401), Algo deu errado (500) |
| App | Início, Qualidade dos dados, Ajustes, Novo orçamento, Orçamentos, Orçamento aberto, Obras, Fornecedores, Preços, Revisão |

## Decisões

- **Frase-guia.** Toda tela do app abre com o próximo passo escrito como frase e a ação principal logo abaixo.
- **Trilho.** Uma linha de cota mostra a etapa do orçamento (Pedido, O que falta, Referências, Proposta, Enviada).
- **Cor.** Paleta Petróleo e sinal do `DESIGN.md`. O amarelo marca só "você está aqui" e o que é urgente.
- **Logo.** É o de `components/Logo.tsx`: barras 1:2:3 em amarelo, petróleo e cor do texto.
- **Entrar, Criar conta, Termos e Instalar** mantêm a estrutura, os textos e o funcionamento de hoje. Só mudam a animação e o acabamento das cores.
- **Página inicial.** Usa o texto de hoje. Tem topo em vidro, luz que segue o mouse, efeitos ligados à rolagem e rodapé novo.
- **Movimento.** Respeita `prefers-reduced-motion` e a opção "Reduzir movimento". Nada fica preso na rolagem quando o movimento está reduzido.
- **Celular.** Abaixo de 760 px as tabelas viram cartões e o menu de baixo mostra Início, Novo, Orçamentos, Revisão e Mais.
- **Telas grandes.** O conteúdo fica centralizado até 1680 px e cresce em 1800, 2300 e 3000 px de largura. O Início vira um painel em colunas.

## Dados

Todos os números, nomes e planos são de exemplo. O QR aponta para `traco.app/instalar`. No app de verdade, o QR é gerado com o endereço atual.

## Versões

`versoes/` guarda cada versão que foi revisada, da v1 à v9. O `index.html` é igual à última.

| Versão | O que mudou |
|---|---|
| v1 | Primeira tentativa com 3 direções. Foi descartada |
| v2 | Direção guiada |
| v3 | Entrar, Criar conta e Termos revistos. Logo real. Novas telas de 404 e carregando |
| v4 | Instalar com QR. 401 e 500 iguais aos da `PaginaDeErro` |
| v5 a v7 | Nova página inicial. Entrar e Criar conta fiéis ao app de hoje |
| v8 | Início em painel e telas grandes. Novo rodapé da página inicial |
| v9 | Celular e tablet: tabelas viram cartões, menu de baixo com "Mais", seletor de tela compacto. Sem erros do axe em 390, 768 e 1440 px |

`capturas/` tem imagens de algumas telas.
