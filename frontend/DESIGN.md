# Traço: regras visuais

Guia de cores, tipografia, bordas e estilos do front. Ainda **não** existe biblioteca de componentes: este arquivo define as regras que ela vai seguir. Toda tela nova deve respeitá-las desde já.

## 1. Princípios

1. **O dado é o protagonista.** Interface sóbria; cor serve para dar significado (status, alerta, ação), nunca para enfeitar.
2. **Todo número mostra de onde veio.** Valor sem fonte visível é erro de interface.
3. **Ausência é explícita.** Dado que não consta no documento aparece como *não identificado*, nunca vazio, zero ou estimativa.
4. **Aproximação não parece definitiva.** Referências históricas sempre acompanham aviso e status de validação.
5. **Densa, mas legível.** Orçamentistas comparam muitas linhas; priorize tabelas alinhadas e espaçamento compacto.

## 2. Cores

### 2.1 Paleta industrial

A identidade usa vermelho na ação principal, grafite nos neutros e bronze nos destaques. Os tokens são globais: landing, autenticação, área interna e conteúdo renderizado em portal compartilham os mesmos valores.

| Token base | Claro | Escuro | Uso |
|---|---|---|---|
| `background` | `#F4F4F3` | `#18191B` | Fundo da página |
| `surface` | `#FFFFFF` | `#25272A` | Cards, tabelas e modais |
| `primary` | `#A51F2B` | `#D64C58` | Ação principal e seleção |
| `secondary` | `#414141` | `#A5A5A5` | Texto secundário e base dos derivados neutros |
| `accent` | `#B77943` | `#D9A16F` | Destaques pontuais da marca |
| `foreground` | `#252525` | `#F2F2F2` | Texto principal |
| `border` | `#DDDDDA` | `#3D4043` | Divisórias e contorno de cards |
| `primary-foreground` | `#FFFFFF` | `#080809` | Texto sobre `primary` |
| `accent-foreground` | `#252525` | `#252525` | Texto sobre `accent` |

Personalidade robusta, elegante, industrial e institucional. Gráficos usam `primary`, `secondary`, `accent`, `muted` e `foreground`, sempre com rótulos que identificam as séries.

### 2.2 Tokens semânticos

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `surface-muted` | mistura de 6% de `secondary` com `surface` | mesma fórmula com os valores escuros | Cabeçalho de tabela, hover e chips |
| `muted` | `secondary` | `secondary` | Texto secundário, unidades e legendas |
| `border-input` | `secondary` | `secondary` | Contorno de campos de formulário |
| `primary-hover` | 88% de `primary` com preto | 88% de `primary` com branco | Hover da ação principal |
| `primary-text` | `primary` | 78% de `primary` com branco | Links e texto pequeno na cor principal |
| `primary-soft` | mistura de 8% de `primary` com `surface` | mesma fórmula com os valores escuros | Fundo de seleção |
| `ring` | `primary` | `primary-text` | Contorno de foco |
| `success` | `#047857` | `#34d399` | Aprovado, concluído |
| `warning` | `#92400e` sobre `#fffbeb` | `#fde68a` sobre `#451a03` | Pendente, requer validação |
| `danger` | `#b91c1c` | `#f87171` | Rejeitado, erro, ação destrutiva |

`globals.css` é a origem única dos tokens. Componentes usam apenas nomes semânticos; os valores derivados acompanham automaticamente o tema. O modo de impressão força os valores claros.

### 2.3 Contraste (WCAG 2.2 AA)

Razões calculadas com os valores finais dos tokens:

| Combinação | Claro | Escuro | Mínimo |
|---|---:|---:|---:|
| `foreground` / `background` | 13,93 : 1 | 15,71 : 1 | 4,5 : 1 |
| `foreground` / `surface` | 15,33 : 1 | 13,38 : 1 | 4,5 : 1 |
| `muted` / `surface` | 10,21 : 1 | 6,08 : 1 | 4,5 : 1 |
| `muted` / `surface-muted` | 9,25 : 1 | 5,48 : 1 | 4,5 : 1 |
| `primary-foreground` / `primary` | 7,42 : 1 | 4,80 : 1 | 4,5 : 1 |
| `primary-foreground` / `primary-hover` | 8,77 : 1 | 5,68 : 1 | 4,5 : 1 |
| `primary-text` / `surface` | 7,42 : 1 | 4,92 : 1 | 4,5 : 1 |
| `border-input` / `surface` | 10,21 : 1 | 6,08 : 1 | 3 : 1 |
| `ring` / `surface` | 7,42 : 1 | 4,92 : 1 | 3 : 1 |

Regras baseadas na [WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html):
- Texto normal usa razão de pelo menos 4,5 : 1; texto grande e componentes gráficos usam pelo menos 3 : 1.
- Cor **nunca** é o único indicador: status sempre tem texto ("Aprovado"), e alerta sempre tem título.
- `accent` é raro: no máximo um elemento de destaque por tela. A ação principal usa `primary`.

### 2.4 Cores de domínio

| Situação | Aparência |
|---|---|
| Revisão **pendente** | Badge `warning` "Pendente de revisão" |
| **Aprovado** | Badge `success` "Aprovado" |
| **Corrigido** pelo revisor | Badge `primary` "Corrigido" |
| **Rejeitado** | Badge `danger` "Rejeitado" |
| **Não identificado** | Texto itálico `muted` em chip com **borda tracejada** `border-input`, com tooltip "O dado não consta no documento de origem. Nenhum valor foi presumido." |
| Similaridade alta (≥ 80%) | Barra `success` |
| Similaridade média (50–79%) | Barra `warning` |
| Similaridade baixa (< 50%) | Barra `danger` |
| **Requer validação da engenharia** | Alerta `warning` com título fixo |
| Documento **superado** (revisão antiga) | Texto riscado `muted` + badge `neutral` "Superado" |

As faixas de similaridade são provisórias até a BDR definir os limites (pendência 4 do plano).

## 3. Tipografia

Família: **Inter** (Google Fonts, licença OFL), fonte corporativa moderna feita para tela. Números usam a própria Inter com `tabular-nums` (alinham em coluna). **JetBrains Mono** só para códigos, versões e nomes de arquivo. As duas são servidas pelo `next/font` junto com o app.

A escala é redefinida em `app/globals.css` (`--text-*`): nada abaixo de 13 px e títulos contidos.

| Uso | Fonte | Tamanho / peso | Tailwind |
|---|---|---|---|
| Título da landing | Inter | 44 px / 600 | `text-6xl font-semibold` |
| Título da página | Inter | 26 px / 600, `tracking-tight` | `text-3xl font-semibold tracking-tight` |
| Título de seção | Inter | 20 px / 600 | `text-xl font-semibold` |
| Título de card | Inter | 16 px / 600 | `text-base font-semibold` |
| Texto (padrão do `body`) | Inter | 15 px / 400 | `text-sm` |
| Legenda, fonte, unidade | Inter | 13 px / 400, `muted` | `text-xs text-muted` |
| **Números e quantitativos** | **Inter** | herda o tamanho | `tabular-nums` |
| KPI | Inter | 26 px / 600 | `text-3xl font-semibold tabular-nums` |
| Nome de arquivo, código | JetBrains Mono | 13–15 px | `font-mono text-xs` |

Regras:
- Números: padrão brasileiro (`1.234,50`) com `Intl.NumberFormat("pt-BR")` e **casas decimais fixas por grandeza** (ex.: m³ e t com 2, unidades inteiras com 0). Em tabelas, alinhar à direita.
- Unidade sempre visível, separada do número por espaço e em `muted`: **1.234,50** m³.
- Textos da interface em português, frases curtas, sem caixa alta em parágrafos. Caixa alta só em rótulos curtos de tabela (`text-xs uppercase tracking-wide`).
- Comprimento de linha de texto corrido: até ~75 caracteres (`max-w-prose`).

## 4. Espaçamento e layout

- Escala de 4 px do Tailwind. Use preferencialmente 1, 2, 3, 4, 6, 8, 12 (4 a 48 px).
- Padding interno de card: 16 px (`p-4`). Entre cards: 16 px (`gap-4`). Entre seções: 32–48 px (`gap-8`/`gap-12`).
- Linha de tabela: 40 px de altura (`h-10`), padding horizontal 12 px.
- Largura máxima do conteúdo: 1280 px (`max-w-7xl`); formulários: 640 px (`max-w-2xl`).
- Grid responsivo mobile-first; tela de comparação lado a lado (2–4 obras) a partir de `lg` (1024 px). Abaixo disso, empilhar.

## 5. Bordas, raios e sombras

| Elemento | Borda | Raio | Sombra |
|---|---|---|---|
| Card, tabela, painel | 1 px `border` | 8 px (`rounded-lg`) | `shadow-xs` |
| Campo de formulário | 1 px `border-input`; erro: `danger` | 6 px (`rounded-md`) | nenhuma |
| Botão | nenhuma (outline: 1 px `border-input`) | 6 px (`rounded-md`) | nenhuma |
| Badge, chip | nenhuma | total (`rounded-full`) | nenhuma |
| Chip "não identificado" | 1 px **tracejada** `border-input` | 4 px (`rounded`) | nenhuma |
| Alerta | **4 px à esquerda** na cor do tom | 6 px (`rounded-md`) | nenhuma |
| Modal, menu suspenso | 1 px `border` | 8 px (`rounded-lg`) | `shadow-lg` |

Regras:
- Sombras só em elementos que flutuam (modal, menu, toast). No resto, separar com borda.
- Divisórias internas: 1 px `border`, sem sombra.
- Não misturar raios dentro do mesmo componente.

## 6. Componentes e estados

**Botões**

| Variante | Uso |
|---|---|
| `primary` | Uma ação principal por tela ou seção (Buscar, Aprovar, Exportar) |
| `secondary` / `outline` | Ações alternativas (Cancelar, Filtrar) |
| `ghost` | Ações em tabela e barra de ferramentas |
| `danger` | Destrutivas (Rejeitar, Excluir); sempre pedir confirmação |

Tamanhos: `sm` 32 px, `md` 40 px (padrão), `lg` 48 px. Alvo de toque mínimo de 24 × 24 px, ideal 40 px.

**Estados interativos**

| Estado | Regra |
|---|---|
| Hover | Escurecer um passo (`primary` → `primary-hover`) ou fundo `surface-muted` |
| Foco | Contorno de 2 px `ring` com afastamento de 2 px (`outline-offset-2`), **sempre visível** com teclado |
| Desabilitado | Opacidade 50%, sem hover, cursor padrão |
| Carregando | Manter o tamanho do botão, trocar o texto por "Carregando…" ou spinner + texto |
| Erro de campo | Borda `danger` + mensagem abaixo em `text-xs text-danger` ligada por `aria-describedby` |

**Formulários**
- Rótulo sempre visível acima do campo; nada de placeholder como rótulo.
- Campos opcionais marcados "(opcional)". Na entrada do pedido, só **tipologia** é obrigatória.
- Validar ao sair do campo e ao enviar, não a cada tecla.

**Tabelas de referências**
- Cabeçalho fixo em `surface-muted`, números à direita, texto à esquerda.
- Linha em hover com `surface-muted`; linha selecionada com `primary-soft`.
- Cada linha com valor extraído mostra a fonte (obra · arquivo · rev. · página/linha) e o link **Abrir fonte ↗**.

**Avisos fixos**
- Toda lista de resultados de busca exibe no topo: *"Referência histórica. Não confirma aplicabilidade à nova obra; a validação é do profissional habilitado."* (alerta `info`).
- Diferença acima do limite configurado exibe o alerta **Requer validação da engenharia** com o motivo (ex.: "Área 42% maior que a referência").

**Vazio, carregando e erro**: toda lista e tela de dados trata os três estados, com texto explicando o que fazer ("Nenhuma obra encontrada. Remova algum filtro.").

## 7. Marca

- Nome: **Traço**. No logotipo, em minúsculas: **traço**.
- Símbolo: três barras horizontais com comprimentos na proporção **1 : 2 : 3** (cimento : areia : brita), de cima para baixo em `accent`, `primary` e `foreground`.
- Área de respiro em volta do logotipo: no mínimo a altura de uma barra.
- Não distorcer, girar, aplicar sombra ou trocar as cores do símbolo.

## 8. Ícones e imagens

- Uma única biblioteca de ícones de traço (sugestão: Lucide), 16 px em texto e 20 px em botões, `stroke-width` 1.75, cor herdada do texto.
- Ícone sozinho (sem texto) exige `aria-label`.
- Prévias de documentos da BDR só via URL assinada da API, nunca salvas em `public/`.

## 9. Modo escuro

- Segue a preferência do sistema (`prefers-color-scheme`), salvo quando o usuário escolhe `data-theme`; os componentes não mudam.
- O fundo usa `#18191B`, as superfícies usam `#25272A` e os contornos usam `#3D4043`, evitando branco puro como fundo.
- `primary-text` clareia o vermelho para texto pequeno; `primary` preserva o valor institucional nos preenchimentos.
- Conteúdo renderizado em portal recebe os mesmos tokens globais da página.

## 10. Checklist para revisar uma tela

- [ ] Usa só tokens semânticos (sem hex ou cor do Tailwind solta no componente)
- [ ] Contraste conforme 2.3; texto nunca usa combinação abaixo de 4,5 : 1
- [ ] Todo valor tem unidade, casas decimais fixas e fonte com "Abrir fonte"
- [ ] Ausências aparecem como *não identificado*
- [ ] Resultados de busca têm o aviso de referência histórica
- [ ] Foco visível no teclado; status com texto, não só cor
- [ ] Estados de vazio, carregando e erro tratados
- [ ] Funciona em 375 px de largura e no modo escuro

## 11. Painel do acervo

`/dashboard` usa o layout do painel comercial (`dudanespolo44-nesp/painel-comercial`):
KPIs, gráficos e filtro por ano. O layout fica em `app/(app)/dashboard/painel.css` e o
componente em `components/painel/PainelAcervo.tsx`.

Os números vêm de `GET /painel`, calculados no banco da empresa ativa; não há snapshot
de planilha no front. Taxa sem orçamento decidido e soma sem nenhum dado informado
aparecem como *não identificado*, nunca como zero. Valores em reais só aparecem com a
permissão `preco:ver`.

## 12. Movimento

- Animações comunicam mudança de estado e não são decorativas, conforme as orientações da [NN/g sobre o papel da animação](https://www.nngroup.com/articles/animation-purpose-ux/).
- Entradas duram cerca de 200 ms e usam `ease-out`; saídas duram cerca de 150 ms e nunca são mais longas que a entrada. Toda animação criada para a interface fica entre 100 e 300 ms, salvo o desenho único do logotipo e componentes com exceção documentada. A faixa segue a pesquisa da [NN/g sobre duração](https://www.nngroup.com/articles/animation-duration/).
- Só `opacity`, `transform`, `translate` e `scale` mudam durante o movimento. `display` e `overlay` podem usar transição discreta apenas para manter um diálogo nativo visível durante a saída, seguindo [`@starting-style` no MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/@starting-style) e o [guia de animações do web.dev](https://web.dev/articles/animations-guide).
- Nada repete automaticamente, exceto indicadores enquanto uma operação está carregando. Movimento automático não essencial termina antes de 5 s, conforme a [WCAG 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html).
- `prefers-reduced-motion: reduce` desliga animações, transições e indicadores, conforme a [WCAG 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html).
