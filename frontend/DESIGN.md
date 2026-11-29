# Traço: regras visuais

Guia de cores, tipografia, bordas e estilos do front. Ainda **não** existe biblioteca de componentes: este arquivo define as regras que ela vai seguir. Toda tela nova deve respeitá-las desde já.

## 1. Princípios

1. **O dado é o protagonista.** Interface sóbria; cor serve para dar significado (status, alerta, ação), nunca para enfeitar.
2. **Todo número mostra de onde veio.** Valor sem fonte visível é erro de interface.
3. **Ausência é explícita.** Dado que não consta no documento aparece como *não identificado*, nunca vazio, zero ou estimativa.
4. **Aproximação não parece definitiva.** Referências históricas sempre acompanham aviso e status de validação.
5. **Densa, mas legível.** Orçamentistas comparam muitas linhas; priorize tabelas alinhadas e espaçamento compacto.

## 2. Cores

### 2.1 Paletas da marca

Inspiradas no canteiro de obra. Use os valores pelos **tokens semânticos** (2.2), não direto.

| Passo | Concreto (neutro) | Aço (primária) | Sinal (destaque) |
|---|---|---|---|
| 50 | `#f7f7f5` | `#eef4fa` | `#fff6ed` |
| 100 | `#ecebe7` | `#d9e6f3` | `#ffead4` |
| 200 | `#dad8d1` | `#b6cde6` | `#ffd1a8` |
| 300 | `#bfbcb2` | `#87acd3` | `#ffb070` |
| 400 | `#9c988c` | `#5585bb` | `#ff8a3d` |
| 500 | `#7d796e` | `#3567a0` | `#f76b15` |
| 600 | `#635f56` | `#285283` | `#e0520b` |
| 700 | `#4e4b44` | `#22436b` | `#b93d0c` |
| 800 | `#383631` | `#1f3959` | `#933212` |
| 900 | `#24231f` | `#1c304a` | `#772b12` |
| 950 | `#161512` | `#121f31` | `#401307` |

Estados usam as paletas padrão do Tailwind: `emerald` (sucesso), `amber` (alerta), `red` (perigo).

### 2.2 Tokens semânticos

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `background` | concreto-50 | concreto-950 | Fundo da página |
| `surface` | `#ffffff` | concreto-900 | Cards, tabelas, modais |
| `surface-muted` | concreto-100 | concreto-800 | Cabeçalho de tabela, linha em hover, chips |
| `border` | concreto-200 | concreto-700 | Divisórias e contorno de cards |
| `border-input` | concreto-500 | concreto-500 | Contorno de campos de formulário |
| `foreground` | concreto-950 | concreto-50 | Texto principal |
| `muted` | concreto-600 | concreto-400 | Texto secundário, unidades, legendas |
| `primary` | aço-600 | aço-300 | Ação principal, links, seleção |
| `primary-hover` | aço-700 | aço-200 | Hover da ação principal |
| `primary-foreground` | `#ffffff` | aço-950 | Texto sobre `primary` |
| `accent` | sinal-500 | sinal-400 | Destaques pontuais: marca, item selecionado no mapa, novidade |
| `accent-foreground` | concreto-950 | concreto-950 | Texto sobre `accent` |
| `success` | emerald-700 | emerald-400 | Aprovado, concluído |
| `warning` | amber-800 (texto) sobre amber-50 | amber-200 sobre amber-950 | Pendente, requer validação |
| `danger` | red-700 | red-400 | Rejeitado, erro, ação destrutiva |
| `ring` | aço-400 | aço-300 | Contorno de foco |

### 2.3 Contraste (WCAG 2.2 AA)

Combinações já medidas:

| Combinação | Contraste | Permitido para |
|---|---|---|
| `foreground` sobre `background` | 17,0 : 1 | Qualquer texto |
| `muted` sobre `surface` | 6,4 : 1 | Qualquer texto |
| Branco sobre `primary` (aço-600) | 8,0 : 1 | Qualquer texto |
| concreto-950 sobre `accent` (sinal-500) | 6,2 : 1 | Qualquer texto |
| **Branco sobre sinal-500** | **3,0 : 1** | **Proibido para texto** |
| sinal-700 sobre branco | 5,6 : 1 | Texto em laranja, quando necessário |
| emerald-700 sobre branco | 5,5 : 1 | Texto de sucesso |
| amber-800 sobre amber-50 | 6,8 : 1 | Texto de alerta |
| red-700 sobre branco | 6,5 : 1 | Texto de erro |
| `border-input` (concreto-500) sobre branco | 4,4 : 1 | Contorno de campo (mínimo 3 : 1) |
| `border` (concreto-200) sobre branco | 1,4 : 1 | **Só decorativo**, nunca como único limite de um controle |
| Escuro: `primary` (aço-300) sobre concreto-900 | 6,6 : 1 | Qualquer texto |
| Escuro: `muted` (concreto-400) sobre concreto-900 | 5,5 : 1 | Qualquer texto |

Regras:
- Texto normal ≥ 4,5 : 1; texto grande (≥ 18 px, ou 14 px em negrito) ≥ 3 : 1; bordas de controles e ícones ≥ 3 : 1.
- Cor **nunca** é o único sinal: status sempre tem texto ("Aprovado"), alerta sempre tem título.
- Laranja (`accent`) é raro: no máximo um elemento de destaque por tela. Ação principal é sempre `primary`.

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
- Linha em hover com `surface-muted`; linha selecionada com `primary-soft` (aço-50).
- Cada linha com valor extraído mostra a fonte (obra · arquivo · rev. · página/linha) e o link **Abrir fonte ↗**.

**Avisos fixos**
- Toda lista de resultados de busca exibe no topo: *"Referência histórica. Não confirma aplicabilidade à nova obra; a validação é do profissional habilitado."* (alerta `info`).
- Diferença acima do limite configurado exibe o alerta **Requer validação da engenharia** com o motivo (ex.: "Área 42% maior que a referência").

**Vazio, carregando e erro**: toda lista e tela de dados trata os três estados, com texto explicando o que fazer ("Nenhuma obra encontrada. Remova algum filtro.").

## 7. Marca

- Nome: **TRAÇO**, sempre em maiúsculas no logotipo e em todas as superfícies visuais: textos, títulos, navegação, mensagens, instalação do app e tela offline.
- Símbolo: três barras horizontais com comprimentos na proporção **1 : 2 : 3** (cimento : areia : brita), de cima para baixo em `accent`, `primary` e `foreground`.
- Área de respiro em volta do logotipo: no mínimo a altura de uma barra.
- Não distorcer, girar, aplicar sombra ou trocar as cores do símbolo.

## 8. Ícones e imagens

- Uma única biblioteca de ícones de traço (sugestão: Lucide), 16 px em texto e 20 px em botões, `stroke-width` 1.75, cor herdada do texto.
- Ícone sozinho (sem texto) exige `aria-label`.
- Prévias de documentos da BDR só via URL assinada da API, nunca salvas em `public/`.

## 9. Modo escuro

- Segue a preferência do sistema (`prefers-color-scheme`). Os tokens semânticos trocam de valor; os componentes não mudam.
- Nunca usar branco puro como fundo no escuro: superfícies vão de concreto-950 a concreto-800.

## 10. Checklist para revisar uma tela

- [ ] Usa só tokens semânticos (sem hex ou cor do Tailwind solta no componente)
- [ ] Contraste conforme 2.3; texto nunca branco sobre laranja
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

## 12. Paleta institucional da área interna

Dashboard, Histórico e planejamento usam `app/(app)/tema.css`, com tokens
restritos a `.app-shell`. Esta paleta prevalece sobre a seção 2 nessas telas.
O login mantém sua apresentação anterior, inclusive os ícones dos provedores.
O modo claro/escuro acompanha `prefers-color-scheme`.

| Aplicação | Light | Dark |
|---|---|---|
| Background | `#F4F4F3` | `#18191B` |
| Surface | `#FFFFFF` | `#25272A` |
| Primary | `#A51F2B` | `#D64C58` |
| Secondary | `#414141` | `#A5A5A5` |
| Accent | `#B77943` | `#D9A16F` |
| Text | `#252525` | `#F2F2F2` |
| Border | `#DDDDDA` | `#3D4043` |

Personalidade robusta, elegante, industrial e institucional. Gráficos usam
vermelho, grafite e cobre, com rótulos que identificam cada série. Superfícies
secundárias e hovers derivam desses tokens. No escuro, `primary-text` clareia o
vermelho para textos pequenos; o preenchimento `primary` mantém o valor exato da
paleta. O texto sobre o preenchimento vermelho usa neutro escuro de alto contraste.

## 13. Nomenclatura do Histórico

A seção antes chamada Orçamentos aparece como **Histórico** em toda a interface,
na navegação desktop/móvel, no painel, nos títulos, nas mensagens e nos atalhos do app.
As ações usam **Novo histórico**, **Planejar histórico** e **Salvar histórico**.
Contagens usam “registros no histórico”. URLs `/orcamentos`, contratos da API,
permissões e identificadores internos mantêm os nomes atuais por compatibilidade.
Nomes e conteúdos de arquivos de origem e registros já salvos são dados, não rótulos
traduzíveis: devem continuar sendo apresentados como cadastrados.
