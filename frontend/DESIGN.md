# TRAÇO: regras visuais

Linguagem **Prancheta de obra**: o TRAÇO se veste do desenho técnico e do canteiro. Toda tela nova (e toda tela refeita) segue este arquivo; o revisor de cada tela confere a seção 10 item por item.

## 1. Princípios

1. **Primeira impressão de obra grande.** Cada tela abre com um título forte em Archivo expandida, sublinhado por uma linha de cota que se desenha uma vez. É o único movimento automático da página.
2. **O dado é o protagonista; a moldura tem personalidade.** O trilho escuro em bordô escuro, os títulos expandidos e os carimbos dão identidade. Tabelas e números continuam limpos, densos e alinhados.
3. **Todo número mostra de onde veio.** Valor extraído aparece com o **carimbo de origem** (5.3). Valor sem fonte visível é erro de interface.
4. **Ausência é explícita.** Dado que não consta no documento aparece como *não identificado*, nunca vazio, zero ou estimativa.
5. **Aproximação não parece definitiva.** Referências históricas sempre acompanham o aviso e o status de validação.
6. **Um próximo passo por tela.** A ação que move o trabalho fica óbvia (botão `primary` ou `sinal`), o resto é secundário. Ninguém precisa procurar o que fazer.
7. **Gaste a ousadia em um lugar.** Cada tela tem **um** momento memorável (herói, KPI gigante, planta que se desenha). Em volta dele, silêncio e alinhamento.

## 2. Cores

### 2.1 Paleta de referência

Paleta industrial: bordô `#A51F2B` como cor principal, grafite `#414141` como secundária e cobre `#B77943` como destaque, sobre fundo `#F4F4F3` e texto `#252525`. No escuro, bordô `#D64C58`, cinza `#A5A5A5` e cobre `#D9A16F`. O bordô guia as ações principais; o cobre marca o próximo passo. Use os tokens semânticos nos componentes.

### 2.2 Tokens semânticos

Os tokens de `app/globals.css` valem para as páginas públicas e a área logada. Ficam em hex (sem `color-mix`) para `scripts/contraste.mjs` conseguir medir.

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `background` | `#f4f4f3` | `#18191b` | Fundo da página |
| `surface` | `#ffffff` | `#25272a` | Cards, tabelas, modais, painéis |
| `surface-muted` | `#f4f4f4` | `#2d2f31` | Cabeçalho de tabela, hover, chips |
| `border` | `#dddddc` | `#3d4043` | Divisórias e contorno decorativo |
| `secondary` | `#414141` | `#a5a5a5` | Grafite: base de `muted` e `border-input` |
| `border-input` | `secondary` | `secondary` | Contorno de campos e controles |
| `foreground` | `#252525` | `#f2f2f2` | Texto principal |
| `muted` | `secondary` | `secondary` | Texto secundário, unidades, legendas |
| `primary` | `#a51f2b` | `#d64c58` | Ação principal (preenchimento), seleção |
| `primary-hover` | `#911b26` | `#db616c` | Hover da ação principal |
| `primary-foreground` | `#ffffff` | `#080809` | Texto sobre `primary` |
| `primary-text` | `primary` | `#df737d` | **Texto** na cor principal (links, rótulos). `.text-primary` já usa este token |
| `primary-soft` | `#f8edee` | `#332a2e` | Fundo de item selecionado |
| `noite` | `#252525` | `#111214` | Grafite das molduras: trilho, herói, rodapé |
| `noite-2` | `#2e2e2e` | `#1f2023` | Superfícies dentro da moldura |
| `noite-foreground` | `#f2f2f2` | `#f2f2f2` | Texto sobre `noite` |
| `noite-muted` | `#a5a5a5` | `#a5a5a5` | Texto secundário sobre `noite` |
| `noite-border` | `#ffffff1f` | `#ffffff1a` | Divisórias sobre `noite` |
| `noite-destaque` | `#df737d` | `#df737d` | Logotipo, cotas e traços sobre `noite` |
| `noite-sinal` | `#d9a16f` | `#d9a16f` | `accent` dentro das molduras `noite` (trilho, menus do celular, landing) |
| `accent` (sinal) | `#b77943` | `#d9a16f` | Cobre: destaque de ação (2.3) |
| `accent-foreground` | `#252525` | `#252525` | Texto sobre `accent` |
| `success` | `#047857` | `#34d399` | Aprovado, concluído |
| `warning` / `warning-bg` | `#92400e` / `#fffbeb` | `#fde68a` / `#451a03` | Pendente, requer validação |
| `danger` | `#b91c1c` | `#f87171` | Erro, rejeitado, destrutivo |
| `ring` | `primary` | `primary-text` | Contorno de foco |
| `grade` | `primary` a 7% | `primary` a 6% | Quadriculado de prancheta |
| `chart-1` … `chart-5` | `primary` `secondary` `accent` `muted` `foreground` | idem | Séries de gráfico |

Cada série de gráfico tem rótulo direto, marcador ou padrão (`chart-2` e `chart-4` coincidem: diferencie por marcador).

### 2.3 Contraste e uso (WCAG 2.2 AA)

`node scripts/contraste.mjs` mede as combinações a partir dos tokens do CSS. Execute ao mudar a paleta.

| Combinação | Claro | Escuro |
|---|---|---|
| `foreground` / `background` | 13,93 : 1 | 15,71 : 1 |
| `foreground` / `surface` | 15,33 : 1 | 13,38 : 1 |
| `muted` / `background` | 9,28 : 1 | 7,14 : 1 |
| `muted` / `surface` | 10,21 : 1 | 6,08 : 1 |
| `muted` / `surface-muted` | 9,28 : 1 | 5,46 : 1 |
| `primary-foreground` / `primary` | 7,42 : 1 | 4,80 : 1 |
| `primary-text` / `surface` | 7,42 : 1 | 4,91 : 1 |
| `primary-text` / `primary-soft` | 6,48 : 1 | 4,56 : 1 |
| `border-input` / `surface` | 10,21 : 1 | 6,08 : 1 |
| `noite-foreground` / `noite` | 13,69 : 1 | 16,74 : 1 |
| `noite-muted` / `noite` | 6,22 : 1 | 7,61 : 1 |
| `noite-sinal` / `noite` | 6,77 : 1 | 8,28 : 1 |
| `accent-foreground` / `noite-sinal` | 6,77 : 1 | 6,77 : 1 |
| `accent-foreground` / `accent` | 4,26 : 1 | 6,77 : 1 |

- **Pendência conhecida:** `accent-foreground` sobre `accent` no claro fica em 4,26 : 1 (abaixo de 4,5). Por isso o botão sinal sobre `noite` usa `noite-sinal`, e sobre fundo claro só vale com texto grande (≥ 18,66 px em negrito) até a paleta ser ajustada.
- Texto normal ≥ 4,5 : 1. Texto grande, bordas de controle, foco e ícones ≥ 3 : 1.
- Use texto nos status e títulos nos alertas para comunicar o estado além da cor.
- Use `primary-text`, nunca `primary`, para texto na cor principal: no escuro, `primary` sobre `surface` fica em 3,6 : 1.
- Use `accent` no botão **Novo orçamento** do trilho, no marcador *Você está aqui*, no indicador do item ativo, no contador de pendências e em um destaque por tela. Sobre fundo claro, use como preenchimento com `accent-foreground`. Sobre `noite`, também pode ser texto ou traço.
- Use `primary` nas ações principais e `danger` nos erros e nas ações destrutivas.

### 2.4 Cores de domínio

| Situação | Aparência |
|---|---|
| Revisão **pendente** | Selo `warning` "Pendente de revisão" |
| **Aprovado** | Selo `success` "Aprovado" |
| **Corrigido** | Selo `primary` "Corrigido" |
| **Rejeitado** | Selo `danger` "Rejeitado" |
| **Não identificado** | Itálico `muted` em chip com **borda tracejada** `border-input` e tooltip "O dado não consta no documento de origem. Nenhum valor foi presumido." |
| Similaridade alta (≥ 80%) / média (50–79%) / baixa (< 50%) | Barra `success` / `warning` / `danger`, sempre com o número |
| **Requer validação da engenharia** | Alerta `warning` com título fixo |
| Documento **superado** | Texto riscado `muted` + selo neutro "Superado" |

## 3. Tipografia

| Família | Papel |
|---|---|
| **Archivo** (eixo de largura, OFL) | Títulos e números de destaque. Expandida = placa de obra. |
| **Inter** (OFL) | Texto, tabelas, formulários. Números com `tabular-nums`. |
| **JetBrains Mono** | **Só** nome de arquivo, código e revisão (dentro do carimbo). Nunca para rótulos ou números comuns. |

| Uso | Estilo | Classe |
|---|---|---|
| Herói da landing | Archivo 125% largura, 800, 56–88 px, `-0.03em`, `text-wrap: balance` | `titulo-display` |
| Título da página (h1) | Archivo 118% largura, 750, 32 px (24 px no celular), `-0.02em` | `titulo-pagina` (automático no `h1` da área logada) |
| Título de seção (h2) | Archivo 108% largura, 650, 20 px | automático no `h2` |
| Título de card (h3) | Archivo 104%, 600, 16 px | automático no `h3` |
| KPI | Archivo 112%, 700, 36–44 px, `tabular-nums` | `numero-kpi` |
| Texto | Inter 15 px / 400 | `text-sm` (padrão do body) |
| Legenda, unidade | Inter 13 px, `muted` | `text-xs text-muted` |
| Cabeçalho de tabela | Inter 13 px / 600, `muted`, **sem caixa alta** | herdado de `.tabela` |

Regras:
- Números: `Intl.NumberFormat("pt-BR")`, casas decimais fixas por grandeza, alinhados à direita em tabela. Unidade sempre visível, separada por espaço, em `muted`: **1.234,50** m³.
- Nada abaixo de 13 px. Texto corrido até ~75 caracteres.
- **Sem caixa alta** em rótulos, sobretítulos ou cabeçalhos. Sem sobretítulo decorativo acima de títulos.
- Não destacar uma palavra do título com cor ou itálico diferente.

## 4. Espaçamento e layout

- Escala de 4 px. Entre seções: 40–56 px. Card: padding 20 px (`p-5`); denso: 16 px.
- **Moldura logada:** trilho escuro `noite` de **248 px** com rótulos (a partir de 1024 px), recolhível para **76 px** só com ícones (preferência salva). De 760 a 1023 px fica recolhido. Abaixo de 760 px vira barra inferior + **Mais**.
- Conteúdo: até 1440 px; formulários até 640 px.
- **Cabeçalho de página** (`<Cabecalho>`): título, frase de contexto de uma linha, ações à direita e a **linha de cota** embaixo, que se desenha da esquerda para a direita ao abrir.
- Comparação lado a lado (2–4 obras) a partir de 1024 px; abaixo, empilhar.

## 5. Bordas, raios, sombras e assinaturas

| Elemento | Borda | Raio | Sombra |
|---|---|---|---|
| Card, tabela, painel | 1 px `border` | 12 px (`rounded-xl`) | nenhuma |
| Card de destaque (próximo passo) | 1 px `border` + **filete sinal de 3 px à esquerda** | 12 px | nenhuma |
| Campo | 1 px `border-input`; erro `danger` | 8 px (`rounded-lg`) | nenhuma |
| Botão | nenhuma (secundário: 1 px `border-input`) | 8 px | nenhuma |
| Selo, chip | nenhuma | total | nenhuma |
| Carimbo de origem | 1 px `border` | 4 px | nenhuma |
| Modal, menu, painel lateral, paleta de comandos | 1 px `border` | 16 px | `shadow-2xl` |

Sombras só no que flutua. Raios: 4 (carimbo, chip não identificado), 8 (controles), 12 (blocos), 16 (flutuantes). Não misturar no mesmo componente.

### 5.1 Linha de cota

A assinatura do TRAÇO: uma linha fina com **traços de chamada** verticais nas pontas, como uma cota de desenho técnico. Usos: sob o título da página (`<Cabecalho>`), trilho de etapas (`<LinhaDeCota>`), medida de grandeza (barra de área, progresso). Desenha-se uma vez ao montar (600–900 ms, `ease-out`); parada com `prefers-reduced-motion`.

### 5.1.1 Landing como prancha técnica

A página pública imita uma folha de projeto: fundo grafite (`--lp-prancha`, igual a `noite`) no herói, no convite final e no rodapé; papel quadriculado (malha de 24 px e de 120 px) nas seções claras. Tudo em traço reto de 1 px, raios de 2 a 4 px, sem vidro fosco, brilho ou sombra difusa. Elementos de desenho, todos decorativos (`aria-hidden`): moldura da folha com marcas de registro, eixos estruturais em traço-ponto com bolhas A–E, elevação de um galpão com treliça, hachura do terreno, cotas com tique oblíquo e marcas de nível, símbolo de corte numerado no topo de cada seção e o carimbo da prancha em volta do convite final. Cota e destaque sobre grafite em `noite-destaque`; sobre papel, em `primary`.

### 5.2 Quadriculado de prancheta

Fundo de herói e de faixas `noite`: grade de 24 px em `grade`, com um vinheta que some nas bordas. Nunca atrás de tabela ou texto longo.

### 5.3 Carimbo de origem

Como o carimbo do desenho técnico: caixa pequena com borda fina, **arquivo** (mono), **rev.**, **pág./aba e linha**, e o link **Abrir fonte ↗**. Componente `<Carimbo>` em `components/ui.tsx`. É a forma padrão de mostrar origem; nunca origem como texto corrido solto.

## 6. Componentes e estados

**Botões** (`botao` em `components/ui.tsx`)

| Variante | Uso |
|---|---|
| `primario` | Uma ação principal por tela ou seção |
| `sinal` | Só **Novo orçamento** e o *próximo passo* em destaque (no máximo um por tela) |
| `secundario` | Ações alternativas |
| `fantasma` | Ações em tabela e barra de ferramentas |
| `perigo` | Destrutivas, sempre com confirmação |

Tamanhos: 32, 40 (padrão), 48 px. Alvo de toque mínimo 40 px no celular.

**Estados**

| Estado | Regra |
|---|---|
| Hover | Escurece um passo, ou fundo `surface-muted` |
| Pressionar | `scale(0.97)` em 120 ms (sem com movimento reduzido) |
| Foco | Contorno 2 px `ring`, afastamento 2 px, **sempre visível** com teclado |
| Desabilitado | Opacidade 50%, sem hover |
| Carregando | Mantém o tamanho; barras do logo + texto "Carregando…" |
| Erro de campo | Borda `danger` + mensagem `text-xs text-danger` ligada por `aria-describedby` |

**Formulários**: rótulo visível acima do campo, nunca placeholder como rótulo; opcionais marcados "(opcional)"; validar ao sair e ao enviar.

**Tabelas** (classe `.tabela`): cabeçalho fixo `surface-muted`, sem caixa alta; linhas de 44 px; números à direita com `tabular-nums`; hover `surface-muted`; selecionada `primary-soft` com filete `primary` à esquerda. Abaixo de 760 px, `.tabela-cartoes`.

**Paleta de comandos** (`Ctrl K` / `⌘ K`): abre de qualquer tela logada; ir para páginas, criar orçamento, abrir configurações, trocar tema. Acessível por teclado (setas, Enter, Esc) e com papel `combobox`/`listbox`.

**Avisos fixos**: toda lista de resultados de busca exibe *"Referência histórica. Não confirma aplicabilidade à nova obra; a validação é do profissional habilitado."*; diferença acima do limite exibe **Requer validação da engenharia** com o motivo.

**Vazio, carregando e erro**: toda lista e tela de dados trata os três. Vazio tem desenho de linha simples (cota ou barras do traço), uma frase do que fazer e um botão.

## 7. Movimento

- **Um** momento orquestrado por tela, ao abrir (linha de cota, KPI contando, planta se desenhando). Nada de fade-up em cada seção.
- Movimento que responde a ação é bem-vindo: abrir painel (200 ms), fechar (160 ms), expandir, confirmar.
- Curva padrão `cubic-bezier(0.23, 1, 0.32, 1)`. Durações entre 120 e 900 ms.
- Animar só `transform`, `opacity`, `clip-path` e `stroke-dashoffset`.
- `prefers-reduced-motion`: tudo parado no estado final.

## 8. Marca, ícones e imagens

- Nome **TRAÇO**, sempre em maiúsculas. Símbolo: três barras 1 : 2 : 3 (cimento : areia : brita), de cima para baixo em `accent`, `primary` (sobre `noite`, use `noite-destaque`) e `foreground` (no `noite`: `noite-foreground`). Não distorcer nem trocar as cores.
- Ícones: Lucide, 16 px em texto, 20 px em botão e menu, `stroke-width` 1.75. Ícone sozinho exige `aria-label`.
- Ilustrações só em traço de linha (desenho técnico), nunca foto genérica nem emoji.
- Documentos da BDR só por URL assinada da API, nunca em `public/`.

## 9. Modo escuro

- Segue o sistema, com escolha manual (`data-theme`). Os tokens trocam; componentes não mudam.
- Os fundos de conteúdo vão de `#18191b` a `#2d2f31`. A moldura usa o grafite `#111214`.

## 10. Checklist para revisar uma tela

O agente revisor aprova a tela só com **todos** os itens verdes.

- [ ] Usa só tokens semânticos (sem hex ou cor do Tailwind solta; `bg-white`, `text-gray-*` etc. reprovam)
- [ ] Abre com `<Cabecalho>` (área logada) ou herói (pública) e tem **um** momento memorável, não vários
- [ ] Hierarquia clara: título → próximo passo → conteúdo; uma ação `primary` por seção, `sinal` no máximo uma vez
- [ ] Contraste conforme 2.3; texto `accent-foreground` sobre sinal, estado destrutivo com `danger`
- [ ] Todo valor tem unidade, casas fixas e origem com `<Carimbo>` / "Abrir fonte"
- [ ] Ausências como *não identificado*; resultados de busca com o aviso de referência histórica
- [ ] Sem caixa alta decorativa, sem sobretítulo, sem palavra destacada no título, sem mono fora de arquivo/código
- [ ] Foco visível no teclado; status com texto; ícone sozinho com `aria-label`
- [ ] Estados de vazio, carregando e erro tratados
- [ ] Funciona em 390 px e 1440 px, no claro e no escuro, sem rolagem horizontal
- [ ] Movimento só em transform/opacity/clip-path/stroke, parado com movimento reduzido
- [ ] `npm run lint` e `npm run typecheck` limpos; testes e2e da tela passando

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

Trilho lateral noite (248 px, recolhível a 76 px, preferência guardada no aparelho): logo, busca com Ctrl/⌘ K (paleta de comandos), botão sinal **Novo orçamento** (abre o Planejar), grupo Trabalho (Início, Orçamentos) e grupo Acervo (Obras, Fornecedores, Tabela de preços, Revisão em lote, com contador de pendências); Configurações e o usuário no rodapé. No celular, barra superior com logo e busca, e barra inferior com Início, **Novo**, Orçamentos, Revisão e **Mais** (Obras, Fornecedores, Tabela de preços, Configurações). Os itens vêm de `lib/navegacao.ts`; a montagem dos grupos fica em `components/AppShell.tsx`.
