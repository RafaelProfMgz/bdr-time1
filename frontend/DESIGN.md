# Traço: regras visuais

Guia de cores, tipografia, bordas e estilos do front. Toda tela nova deve respeitar estas regras.

## 1. Princípios

1. **O dado é o protagonista.** Interface sóbria; cor serve para dar significado (status, alerta, ação), nunca para enfeitar.
2. **Todo número mostra de onde veio.** Valor sem fonte visível é erro de interface.
3. **Ausência é explícita.** Dado que não consta no documento aparece como *não identificado*, nunca vazio, zero ou estimativa.
4. **Aproximação não parece definitiva.** Referências históricas sempre acompanham aviso e status de validação.
5. **Densa, mas legível.** Orçamentistas comparam muitas linhas; priorize tabelas alinhadas e espaçamento compacto.

## 2. Cores

Paleta **Petróleo e sinal**: petróleo (primária) para ação e seleção, amarelo-sinal (destaque) raro, neutros Concreto, vermelho só para erro e ação destrutiva.

### 2.1 Paletas da marca

Use os valores pelos **tokens semânticos** (2.2), não direto.

| Passo | Concreto (neutro) | Petróleo (primária) | Sinal (destaque) |
|---|---|---|---|
| 50 | `#f7f7f5` | `#e6f1f1` | `#fff9e0` |
| 100 | `#ecebe7` | `#cce4e5` | `#fff0b3` |
| 200 | `#dad8d1` | `#7acdd1` | `#ffe066` |
| 300 | `#bfbcb2` | `#4db6bb` | `#f9cf33` |
| 400 | `#9c988c` | `#2f9298` | `#f5c10f` |
| 500 | `#7d796e` | `#1b7a80` | `#f2b705` |
| 600 | `#635f56` | `#0e5a5f` | `#c79600` |
| 700 | `#4e4b44` | `#0a4448` | `#946d00` |
| 800 | `#383631` | `#0b4044` | `#6b4e00` |
| 900 | `#24231f` | `#0f3a3d` | `#4a3600` |
| 950 | `#161512` | `#062b2e` | `#2a1f00` |

Estados: `emerald` (sucesso), `amber` (alerta) do Tailwind; **perigo** é vermelho próprio (`#b42318` no claro, `#f97066` no escuro). Vermelho não é cor de marca: aparece só em erro, rejeição e ação destrutiva.

### 2.2 Tokens semânticos

Definidos em `app/globals.css` (páginas públicas) e `app/(app)/tema.css` (escopo `.app-shell`, telas logadas). Os dois usam os mesmos nomes e a mesma primária, accent e perigo; os neutros da área logada são `#f4f4f3`/`#18191b` em vez da escala Concreto pura.

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `background` | `#f4f4f3` (público: concreto-50) | `#18191b` (público: concreto-950) | Fundo da página |
| `surface` | `#ffffff` | `#25272a` (público: concreto-900) | Cards, tabelas, modais, painéis |
| `surface-muted` | cinza 6% sobre surface | idem | Cabeçalho de tabela, hover, chips |
| `border` | `#ddddda` | `#3d4043` | Divisórias e contorno de cards (decorativo) |
| `border-input` | `#414141` | `#a5a5a5` | Contorno de campos |
| `foreground` | `#252525` | `#f2f2f2` | Texto principal |
| `muted` | `#414141` | `#a5a5a5` | Texto secundário, unidades, legendas |
| `primary` | `#0e5a5f` | `#4db6bb` | Ação principal, links, seleção |
| `primary-hover` | `#0a4448` | `#7acdd1` | Hover da ação principal |
| `primary-foreground` | `#ffffff` | `#062b2e` | Texto sobre `primary` |
| `primary-soft` | `#e6f1f1` | `#0f3a3d` | Fundo de item selecionado, chips de ação |
| `primary-text` | = `primary` | = `primary` | Texto na cor primária (áreas logadas) |
| `accent` | `#f2b705` | `#f2b705` | Destaque raro (2.3) |
| `accent-foreground` | `#161512` | `#161512` | Texto sobre `accent`; **nunca branco** |
| `success` | emerald-700 `#047857` | emerald-400 `#34d399` | Aprovado, concluído |
| `warning` / `warning-bg` | amber-800 sobre amber-50 | amber-200 sobre amber-950 | Pendente, requer validação |
| `danger` | `#b42318` | `#f97066` | Erro, rejeitado, ação destrutiva |
| `ring` | `#1b7a80` | `#4db6bb` | Contorno de foco |
| `chart-1` … `chart-5` | `#0e5a5f` `#a67c00` `#4b5e9e` `#7d796e` `#8a5a9e` | `#4db6bb` `#f2b705` `#8fa2e0` `#a5a5a5` `#c79bdb` | Séries de gráfico |
| `sidebar*` | derivados de `surface`, `foreground`, `primary`, `border` | idem | Menu lateral |

Gráficos: cada série tem também **rótulo direto, marcador de forma diferente ou padrão**; a cor sozinha nunca identifica a série. As cinco cores variam em luminosidade e matiz.

### 2.3 Contraste (WCAG 2.2 AA)

Medido por `node scripts/contraste.mjs` (fórmula de luminância relativa do WCAG; sai com erro se um par ficar abaixo do mínimo). Reexecute ao mudar qualquer token e atualize a tabela.

| Combinação | Claro | Escuro | Permitido para |
|---|---|---|---|
| `foreground` sobre `surface` | 15,3 : 1 | 13,4 : 1 | Qualquer texto |
| `foreground` sobre `background` | 13,9 : 1 | 15,7 : 1 | Qualquer texto |
| `muted` sobre `surface` | 10,2 : 1 | 6,1 : 1 | Qualquer texto |
| `primary-foreground` sobre `primary` | 7,9 : 1 | 6,3 : 1 | Qualquer texto |
| `primary-foreground` sobre `primary-hover` | 10,9 : 1 | 8,2 : 1 | Qualquer texto |
| `primary` sobre `surface` (link) | 7,9 : 1 | 6,2 : 1 | Qualquer texto |
| `primary` sobre `primary-soft` | 6,9 : 1 | 5,2 : 1 | Qualquer texto |
| `accent-foreground` sobre `accent` | 10,0 : 1 | 10,0 : 1 | Qualquer texto |
| **Branco sobre `accent`** | **1,8 : 1** | n/a | **Proibido para texto e ícone** |
| `accent` sobre `surface` | 1,8 : 1 | 8,2 : 1 | No claro, só preenchimento com texto escuro; nunca texto ou ícone solto |
| `danger` sobre `surface` | 6,6 : 1 | 5,4 : 1 | Texto de erro |
| `success` sobre `surface` | 5,5 : 1 | 7,8 : 1 | Texto de sucesso |
| `warning` sobre `warning-bg` | 6,8 : 1 | 12,0 : 1 | Texto de alerta |
| `border-input` sobre `surface` | 10,2 : 1 | 6,1 : 1 | Contorno de campo (mínimo 3 : 1) |
| `ring` sobre `surface` | 5,1 : 1 | 6,2 : 1 | Foco (mínimo 3 : 1); sobre `background` 4,6 : 1 e 7,3 : 1 |
| `border` sobre `surface` | 1,4 : 1 | 1,4 : 1 | **Só decorativo**, nunca único limite de um controle |
| `chart-1` … `chart-5` sobre `surface` | 7,9 · 3,8 · 6,2 · 4,4 · 5,2 | 6,2 · 8,2 · 6,0 · 6,1 · 6,5 | Marcas gráficas (mínimo 3 : 1) |

Regras:
- Texto normal ≥ 4,5 : 1; texto grande (≥ 18 px, ou 14 px em negrito) ≥ 3 : 1; bordas de controles, foco e ícones ≥ 3 : 1.
- Cor **nunca** é o único sinal: status sempre tem texto ("Aprovado"), alerta sempre tem título.
- **O `accent` (amarelo-sinal) é raro**: no máximo um elemento por tela (marca, item novo, destaque pontual), sempre com `accent-foreground` por cima e, no claro, borda ou fundo que o separe do `surface`. Ação principal é sempre `primary`. Vermelho nunca é ação principal.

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
- Linha em hover com `surface-muted`; linha selecionada com `primary-soft` (petróleo-50).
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
- Nunca usar branco puro como fundo no escuro: superfícies vão de `#18191b` a `#25272a`. O `primary` claro do escuro mantém ≥ 4,5 : 1 sobre elas (2.3).

## 10. Checklist para revisar uma tela

- [ ] Usa só tokens semânticos (sem hex ou cor do Tailwind solta no componente)
- [ ] Contraste conforme 2.3; texto nunca branco sobre amarelo-sinal; vermelho só em erro/destrutivo
- [ ] Todo valor tem unidade, casas decimais fixas e fonte com "Abrir fonte"
- [ ] Ausências aparecem como *não identificado*
- [ ] Resultados de busca têm o aviso de referência histórica
- [ ] Foco visível no teclado; status com texto, não só cor
- [ ] Estados de vazio, carregando e erro tratados
- [ ] Funciona em 375 px de largura e no modo escuro

## 11. Painel de métricas

`/dashboard?aba=qualidade` (componente `components/painel/PainelMetricas.tsx`) mostra a qualidade do acervo e o
antes × depois. Os números vêm de `GET /painel`, calculados no banco da empresa ativa; não há
snapshot no front. Percentual sem base aparece como *sem dados* e métrica da baseline ainda
não medida como *não medido*, nunca como zero.

## 12. Rotas e painéis

Contrato de navegação do app. Detalhe, importação, comparação e configurações **não são rotas**: abrem como painel ou diálogo controlado por parâmetro da URL, em cima da página que o usuário já está vendo. Assim o link é compartilhável, o botão Voltar fecha o painel e a lista não perde rolagem nem filtros.

### 12.1 Páginas

| Rota | Conteúdo | Parâmetros |
|---|---|---|
| `/dashboard` | Início | `aba=comercial\|qualidade` (absorve `/painel`), `config=` |
| `/projetar` | Planejar um orçamento (também "Novo orçamento") | |
| `/historicos`, `/historicos/[id]` | Orçamentos e o detalhe de um orçamento | |
| `/obras` | Obras e armazéns | `aba=obras\|armazens`, `id=` (detalhe em painel), `comparar=1,2` |
| `/fornecedores` | Fornecedores | `id=` (detalhe), `importar=1` |
| `/precos` | Tabela de preços | `importar=1` |
| `/revisao` | Revisão em lote | `documento=`, `aba=` (absorve `/revisao/aba`) |
| `/`, `/login`, `/cadastro`, `/termos`, `/instalar`, `/401` | Públicas | |

Configurações (empresa e conta) é o diálogo `?config=empresa|conta`, disponível em **qualquer** página do app. Abrir é `<Link href="?config=conta" scroll={false}>`.

### 12.2 Rotas antigas

| Antiga | Nova |
|---|---|
| `/obras/[id]` | `/obras?id=:id` |
| `/obras/comparar?ids=1,2` | `/obras?comparar=1,2` |
| `/armazens` | `/obras?aba=armazens` |
| `/armazens/[id]` | `/obras?aba=armazens&id=:id` |
| `/acervo` | `/obras` |
| `/fornecedores/[id]` | `/fornecedores?id=:id` |
| `/fornecedores/importar` | `/fornecedores?importar=1` |
| `/precos/importar` | `/precos?importar=1` |
| `/empresa`, `/conta` | `/dashboard?config=empresa`, `/dashboard?config=conta` |
| `/painel` | `/dashboard?aba=qualidade` |
| `/revisao/aba?documento=&aba=` | `/revisao?documento=&aba=` |

A tabela vive em `lib/rotas.ts` (`REDIRECTS_LEGADOS`) e `next.config.ts` a consome como redirects permanentes. Cada item tem `ativo`. **Quem remove uma página antiga vira o `ativo` correspondente para `true` no mesmo commit**: enquanto estiver `false` a página antiga ainda serve, porque redirect vence o sistema de arquivos. Rotas estáticas (`/fornecedores/importar`, `/obras/comparar`) ficam antes de `/:id` na lista. A query original é repassada ao destino pelo Next. Links internos novos usam `rotas.*` de `lib/rotas.ts`, nunca a rota antiga.

### 12.3 Primitivos

- `hooks/use-parametro-url.ts`: `useParametroUrl("aba")` e `useParametrosUrl()` (`ler`, `escrever({ id: "3", aba: null })`, `modo: "push"` para abrir, `replace` por padrão). Sem rolagem. Usa `useSearchParams`, então o componente que o chama fica dentro de `<Suspense>`.
- `components/PainelLateral.tsx`: `<PainelLateral parametro="id" titulo="Obra" largura="md">{(id) => …}</PainelLateral>`. Já traz o `Suspense`. Abre com `?id=`, fecha com Esc, botão Fechar ou Voltar. Abaixo de 1280 px é modal (fundo escurecido, foco preso e devolvido a quem abriu); a partir de 1280 px é lateral sem fundo, a lista continua clicável e trocar o `id` troca o conteúdo sem fechar. Largura `sm` 24 rem, `md` 32 rem, `lg` 44 rem. Entrada de 200 ms e saída de 160 ms, `ease-out`, sem animação com `prefers-reduced-motion`.
- `components/ConfiguracoesDialog.tsx`: montado em `AppShell`; abas Empresa e Conta reaproveitam `PainelEmpresa` e `PainelConta`.
- Alvos de toque ≥ 40 px, foco visível (`outline-ring`), ícone sozinho com `aria-label`.

### 12.4 Menu

Menu lateral: botão primário **Novo orçamento** fixo no topo; grupo Trabalho (Início, Planejar, Orçamentos) e grupo Acervo (Obras, Fornecedores, Tabela de preços, Revisão em lote); Configurações no rodapé, junto do usuário. No celular, a barra inferior tem Início, Planejar, Orçamentos, Obras e **Mais** (Fornecedores, Tabela de preços, Revisão em lote, Configurações). A fonte dos itens é `lib/navegacao.ts`.
