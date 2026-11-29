import type { Metadata } from "next";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  AudioLines,
  BarChart3,
  Building2,
  Check,
  CircleHelp,
  Database,
  FileCheck2,
  FileSearch,
  FileText,
  FolderOpen,
  History,
  LockKeyhole,
  MessageSquareText,
  PencilLine,
  Search,
  ShieldCheck,
  Table2,
  UserCheck,
  X,
} from "lucide-react";
import { SeletorTema } from "@/components/app/SeletorTema";
import { FundoQuadriculado } from "@/components/FundoQuadriculado";
import { Logo } from "@/components/Logo";
import { MenuLanding } from "@/components/landing/MenuLanding";
import { NaoIdentificado } from "@/components/ui";

export const metadata: Metadata = {
  title: "Traço | Referências históricas para orçamentação",
  description:
    "Encontre obras semelhantes, compare quantitativos e monte sugestões rastreáveis a partir do histórico da empresa.",
};

const FOCO =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const NAVEGACAO = [
  ["#produto", "Produto"],
  ["#como-funciona", "Como funciona"],
  ["#seguranca", "Segurança"],
  ["#faq", "FAQ"],
] as const;

const CONFIANCA: { titulo: string; texto: string; icone: LucideIcon }[] = [
  {
    titulo: "Origem rastreável",
    texto: "Arquivo, revisão, aba e linha.",
    icone: FileCheck2,
  },
  {
    titulo: "Revisão humana",
    texto: "O acervo consultável passa por aprovação.",
    icone: UserCheck,
  },
  {
    titulo: "Dados isolados por empresa",
    texto: "O acesso respeita o vínculo de cada pessoa.",
    icone: Building2,
  },
  {
    titulo: "Ausência explícita",
    texto: "O que não consta não vira estimativa.",
    icone: CircleHelp,
  },
];

const ANTES = [
  "Depender da memória para lembrar obras comparáveis.",
  "Abrir pastas e documentos um a um.",
  "Cruzar planilhas com estruturas diferentes.",
  "Refazer cálculos para recuperar contexto.",
];

const COM_TRACO = [
  "Buscar referências no acervo da empresa.",
  "Comparar diferenças e lacunas visíveis.",
  "Ajustar quantitativos com julgamento humano.",
  "Salvar a sugestão com a origem dos valores.",
];

const PASSOS: {
  titulo: string;
  texto: string;
  icone: LucideIcon;
  tipo: "pedido" | "comparacao" | "montagem";
}[] = [
  {
    titulo: "Descreva o pedido",
    texto:
      "Informe o que o cliente precisa por texto, PDF com texto, XLSX, CSV, TXT, MD ou áudio.",
    icone: MessageSquareText,
    tipo: "pedido",
  },
  {
    titulo: "Compare referências",
    texto:
      "Veja diferenças e lacunas antes de escolher quais obras entram como referência.",
    icone: Search,
    tipo: "comparacao",
  },
  {
    titulo: "Monte com rastreabilidade",
    texto:
      "Consulte média, mediana e moda, ajuste os quantitativos e salve a sugestão com contexto.",
    icone: Table2,
    tipo: "montagem",
  },
];

type TipoCapacidade =
  | "formatos"
  | "similaridade"
  | "estatisticas"
  | "origem"
  | "ausencia"
  | "ajuste";

const CAPACIDADES: {
  titulo: string;
  texto: string;
  icone: LucideIcon;
  tipo: TipoCapacidade;
  classe: string;
}[] = [
  {
    titulo: "Entradas em formatos de trabalho",
    texto:
      "O pedido pode chegar por texto, PDF com texto selecionável, XLSX, CSV, TXT, MD ou áudio.",
    icone: FileText,
    tipo: "formatos",
    classe: "md:col-span-2 xl:col-span-7",
  },
  {
    titulo: "Similaridade explicada",
    texto:
      "A comparação mostra atributos em comum, diferenças e lacunas. A escolha das obras continua com o usuário.",
    icone: Search,
    tipo: "similaridade",
    classe: "xl:col-span-5",
  },
  {
    titulo: "Estatísticas lado a lado",
    texto: "Média, mediana e moda apoiam a leitura sem esconder a variação das referências.",
    icone: BarChart3,
    tipo: "estatisticas",
    classe: "xl:col-span-4",
  },
  {
    titulo: "Origem junto do valor",
    texto: "Cada quantitativo mantém arquivo, revisão, aba e linha disponíveis para conferência.",
    icone: History,
    tipo: "origem",
    classe: "md:col-span-2 xl:col-span-8",
  },
  {
    titulo: "Ausência sem suposição",
    texto: "Quando a informação não consta na fonte, a interface mostra isso explicitamente.",
    icone: CircleHelp,
    tipo: "ausencia",
    classe: "xl:col-span-5",
  },
  {
    titulo: "Ajuste humano preservado",
    texto: "O profissional escolhe referências, altera quantitativos e decide o que salvar.",
    icone: PencilLine,
    tipo: "ajuste",
    classe: "xl:col-span-7",
  },
];

const PERGUNTAS = [
  {
    pergunta: "O Traço faz o orçamento sozinho?",
    resposta:
      "Não. O Traço organiza referências históricas e ajuda a montar uma sugestão. A análise e a decisão final continuam com o orçamentista e com os profissionais responsáveis.",
  },
  {
    pergunta: "Quais formatos são aceitos?",
    resposta:
      "Texto digitado, PDF com texto selecionável, XLSX, CSV, TXT, MD e áudio. No MVP, PDF digitalizado sem texto selecionável não entra no fluxo.",
  },
  {
    pergunta: "Como o Traço rastreia os valores?",
    resposta:
      "O valor é apresentado com sua origem: arquivo, revisão, aba e linha. Assim, o usuário pode conferir o contexto antes de usar a referência.",
  },
  {
    pergunta: "O que acontece quando um dado está ausente?",
    resposta:
      "A interface mostra “não identificado”. O Traço não transforma ausência em zero, média ou estimativa.",
  },
  {
    pergunta: "Como funciona o isolamento entre empresas?",
    resposta:
      "Pessoas acessam apenas as empresas às quais estão vinculadas. O servidor valida a empresa ativa antes de liberar os dados protegidos.",
  },
  {
    pergunta: "O Traço lê PDF digitalizado?",
    resposta:
      "No MVP, não. PDF sem texto selecionável é recusado; o arquivo precisa conter texto selecionável para ser processado.",
  },
  {
    pergunta: "Como uma nova empresa começa a usar o Traço?",
    resposta:
      "O ponto de entrada é “Solicitar acesso”, que leva ao cadastro inicial já disponível no produto.",
  },
];

function Icone({ icone: Icone, className = "size-5" }: { icone: LucideIcon; className?: string }) {
  return <Icone aria-hidden="true" className={className} strokeWidth={1.75} />;
}

function Cabecalho() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95">
      <a
        href="#conteudo"
        className={`sr-only rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] ${FOCO}`}
      >
        Pular para o conteúdo
      </a>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
        <Link
          href="/"
          aria-label="Traço — página inicial"
          className={`inline-flex min-h-10 shrink-0 items-center rounded-md ${FOCO}`}
        >
          <Logo />
        </Link>

        <nav aria-label="Navegação principal" className="hidden items-center gap-1 xl:flex">
          {NAVEGACAO.map(([href, rotulo]) => (
            <a
              key={href}
              href={href}
              className={`inline-flex min-h-10 items-center rounded-md px-3 font-medium text-muted hover:bg-surface-muted hover:text-foreground ${FOCO}`}
            >
              {rotulo}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 xl:flex">
          <SeletorTema className="[&>button]:h-10 [&>button]:w-10" />
          <Link
            href="/login"
            className={`inline-flex min-h-10 items-center justify-center rounded-md px-3 font-medium text-foreground hover:bg-surface-muted ${FOCO}`}
          >
            Entrar
          </Link>
          <Link
            href="/cadastro"
            className={`inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary-hover ${FOCO}`}
          >
            Solicitar acesso
          </Link>
        </div>

        <div className="flex min-w-0 items-center gap-1 xl:hidden">
          <Link
            href="/login"
            className={`inline-flex min-h-10 items-center justify-center rounded-md px-2.5 font-medium text-foreground hover:bg-surface-muted ${FOCO}`}
          >
            Entrar
          </Link>
          <MenuLanding />
        </div>
      </div>
    </header>
  );
}

function MockProduto() {
  return (
    <figure className="min-w-0">
      <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-lg">
        <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-muted px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
              <MessageSquareText aria-hidden="true" className="size-4" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-foreground">Nova referência</p>
              <p className="text-xs text-muted">Pedido fictício</p>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-border px-2 py-1 text-xs font-medium text-muted">
            Exemplo
          </span>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <div className="ml-auto max-w-[92%] rounded-lg bg-primary px-4 py-3 text-primary-foreground sm:max-w-[84%]">
            <p className="text-xs font-semibold tracking-wide uppercase">Pedido</p>
            <p className="mt-1 text-sm">
              Armazém graneleiro de 4.800 m² com fundação em estaca hélice contínua.
            </p>
          </div>

          <div className="rounded-lg border border-border bg-background p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                  Obra semelhante
                </p>
                <p className="mt-1 font-semibold text-foreground">Armazém Horizonte · obra fictícia</p>
                <p className="mt-1 text-xs text-muted">5.000 m² · fundação em estaca hélice</p>
              </div>
              <span className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">
                Similaridade alta · exemplo fictício
              </span>
            </div>

            <div className="mt-4 rounded-lg border border-border bg-surface p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="font-medium text-foreground">Concreto fck 30 MPa</p>
                <p className="whitespace-nowrap font-semibold tabular-nums text-foreground">
                  1.180,00 <span className="font-normal text-muted">m³</span>
                </p>
              </div>
              <div className="mt-3 flex gap-2 border-t border-border pt-3 text-xs text-muted">
                <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
                <p className="min-w-0 break-words">
                  <span className="font-mono">ORC_R02.xlsx</span> · revisão R02 · aba Orçamento · linha 18
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 flex items-center justify-center gap-2 text-center text-xs text-muted">
        <CircleHelp aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
        Exemplo ilustrativo · dados fictícios
      </figcaption>
    </figure>
  );
}

function RecortePasso({ tipo }: { tipo: (typeof PASSOS)[number]["tipo"] }) {
  if (tipo === "pedido") {
    return (
      <div className="mt-5 rounded-lg border border-border bg-background p-3">
        <div className="flex items-center gap-2 text-xs font-medium text-muted">
          <AudioLines aria-hidden="true" className="size-4" strokeWidth={1.75} />
          Entradas aceitas
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {["Texto", "PDF com texto", "XLSX", "CSV", "TXT", "MD", "Áudio"].map((formato) => (
            <span key={formato} className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs">
              {formato}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (tipo === "comparacao") {
    return (
      <div className="mt-5 space-y-2 rounded-lg border border-border bg-background p-3 text-xs">
        <div className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2">
          <span className="flex items-center gap-2 font-medium">
            <Check aria-hidden="true" className="size-4 text-success" strokeWidth={1.75} />
            Obra A escolhida
          </span>
          <span className="text-muted">área próxima</span>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2">
          <span className="font-medium">Obra B</span>
          <span className="italic text-muted">capacidade não identificada</span>
        </div>
        <p className="pt-1 text-muted">Diferenças e lacunas permanecem visíveis.</p>
      </div>
    );
  }

  return (
    <div className="mt-5 rounded-lg border border-border bg-background p-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Média", "1.180,00"],
          ["Mediana", "1.150,00"],
          ["Moda", "1.120,00"],
        ].map(([rotulo, valor]) => (
          <div key={rotulo} className="min-w-0 rounded-md bg-surface px-1 py-2">
            <p className="truncate text-xs text-muted">{rotulo}</p>
            <p className="mt-1 truncate text-xs font-semibold tabular-nums">{valor}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">Valores fictícios · ajuste e salvamento pelo usuário</p>
    </div>
  );
}

function VisualCapacidade({ tipo }: { tipo: TipoCapacidade }) {
  if (tipo === "formatos") {
    return (
      <div className="mt-5 flex flex-wrap gap-2">
        {["PDF com texto", "XLSX", "CSV", "TXT", "MD", "Áudio"].map((formato) => (
          <span key={formato} className="rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium">
            {formato}
          </span>
        ))}
      </div>
    );
  }

  if (tipo === "similaridade") {
    return (
      <div className="mt-5 grid gap-2 text-xs sm:grid-cols-3 xl:grid-cols-1">
        {["Em comum", "Diferenças", "Lacunas"].map((rotulo) => (
          <div key={rotulo} className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2">
            <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
            {rotulo}
          </div>
        ))}
      </div>
    );
  }

  if (tipo === "estatisticas") {
    return (
      <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
        {[
          ["Média", "Σ ÷ n"],
          ["Mediana", "valor central"],
          ["Moda", "mais frequente"],
        ].map(([rotulo, descricao]) => (
          <div key={rotulo} className="rounded-md bg-surface-muted px-2 py-3">
            <p className="font-semibold">{rotulo}</p>
            <p className="mt-1 text-muted">{descricao}</p>
          </div>
        ))}
      </div>
    );
  }

  if (tipo === "origem") {
    return (
      <div className="mt-5 rounded-lg border border-border bg-background p-3 text-xs text-muted">
        <span className="font-mono text-foreground">ORC_R02.xlsx</span> · revisão R02 · aba Orçamento · linha 18
        <p className="mt-2 italic">Exemplo fictício de uma referência rastreável.</p>
      </div>
    );
  }

  if (tipo === "ausencia") {
    return (
      <div className="mt-5 rounded-lg border border-border bg-background p-3">
        <p className="text-xs text-muted">Capacidade de armazenagem</p>
        <div className="mt-2">
          <NaoIdentificado />
        </div>
      </div>
    );
  }

  return (
    <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
      {["Escolher referência", "Ajustar", "Salvar"].map((acao, indice) => (
        <div key={acao} className="flex items-center gap-2">
          {indice > 0 ? <ArrowRight aria-hidden="true" className="size-4 text-muted" strokeWidth={1.75} /> : null}
          <span className="rounded-full border border-border bg-background px-2.5 py-1 font-medium">{acao}</span>
        </div>
      ))}
    </div>
  );
}

export default function Inicio() {
  return (
    <div className="flex min-h-full flex-1 flex-col overflow-x-clip">
      <Cabecalho />

      <main id="conteudo" tabIndex={-1} className="flex-1 outline-none">
        <section aria-labelledby="titulo-principal" className="relative overflow-hidden">
          <FundoQuadriculado className="opacity-30" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:px-8 xl:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] xl:gap-16 xl:py-24">
            <div className="min-w-0">
              <p className="max-w-prose text-xs font-semibold tracking-[0.14em] text-primary uppercase">
                Referências históricas para orçamentação
              </p>
              <h1
                id="titulo-principal"
                className="mt-4 max-w-3xl text-4xl leading-[1.12] font-semibold tracking-tight text-balance sm:text-5xl xl:text-6xl"
              >
                O histórico das suas obras, pronto para o próximo orçamento.
              </h1>
              <p className="mt-6 max-w-2xl text-base text-muted sm:text-lg">
                Encontre referências semelhantes, compare quantitativos e monte uma sugestão com a origem de cada
                valor — sem substituir o julgamento do orçamentista.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/cadastro"
                  className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover sm:w-auto ${FOCO}`}
                >
                  Solicitar acesso
                  <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.75} />
                </Link>
                <a
                  href="#como-funciona"
                  className={`inline-flex min-h-11 w-full items-center justify-center rounded-md border border-border-input bg-surface px-5 font-semibold text-foreground hover:bg-surface-muted sm:w-auto ${FOCO}`}
                >
                  Ver como funciona
                </a>
              </div>

              <p className="mt-4 text-sm text-muted">
                Já usa o Traço?{" "}
                <Link href="/login" className={`rounded-sm font-semibold text-primary underline-offset-4 hover:underline ${FOCO}`}>
                  Entrar
                </Link>
              </p>
            </div>

            <MockProduto />
          </div>
        </section>

        <section aria-labelledby="titulo-confianca" className="border-y border-border bg-surface">
          <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <h2 id="titulo-confianca" className="sr-only">
              Princípios de confiança
            </h2>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4 lg:gap-8">
              {CONFIANCA.map((item) => (
                <li key={item.titulo} className="min-w-0">
                  <Icone icone={item.icone} className="size-5 text-primary" />
                  <h3 className="mt-3 text-sm font-semibold text-foreground sm:text-base">{item.titulo}</h3>
                  <p className="mt-1 text-xs text-muted sm:text-sm">{item.texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="titulo-problema">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold tracking-[0.14em] text-primary uppercase">Do acervo à decisão</p>
              <h2 id="titulo-problema" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                O histórico existe. O contexto costuma ficar espalhado.
              </h2>
              <p className="mt-4 max-w-2xl text-base text-muted">
                O Traço transforma a busca manual por referências em um fluxo de comparação que mantém a decisão nas
                mãos do profissional.
              </p>
            </div>

            <div className="mt-10 grid gap-6 lg:grid-cols-2">
              <article className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="inline-flex size-10 items-center justify-center rounded-md bg-surface-muted text-muted">
                    <FolderOpen aria-hidden="true" className="size-5" strokeWidth={1.75} />
                  </span>
                  <h3 className="text-xl font-semibold">Antes: procura manual</h3>
                </div>
                <ul className="mt-5 space-y-3">
                  {ANTES.map((item) => (
                    <li key={item} className="flex gap-3 text-base text-muted">
                      <X aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>

              <article className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="inline-flex size-10 items-center justify-center rounded-md bg-primary-soft text-primary">
                    <Database aria-hidden="true" className="size-5" strokeWidth={1.75} />
                  </span>
                  <h3 className="text-xl font-semibold">Com Traço: contexto no fluxo</h3>
                </div>
                <ul className="mt-5 space-y-3">
                  {COM_TRACO.map((item) => (
                    <li key={item} className="flex gap-3 text-base text-foreground">
                      <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" strokeWidth={1.75} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          </div>
        </section>

        <section id="como-funciona" aria-labelledby="titulo-como" className="scroll-mt-20 border-y border-border bg-surface">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold tracking-[0.14em] text-primary uppercase">Como funciona</p>
              <h2 id="titulo-como" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                Do pedido à sugestão rastreável.
              </h2>
              <p className="mt-4 max-w-2xl text-base text-muted">
                Três etapas claras para pesquisar o acervo, entender as referências e montar um ponto de partida.
              </p>
            </div>

            <ol className="relative mt-10 grid gap-6 xl:grid-cols-3">
              <span
                aria-hidden="true"
                className="absolute top-5 right-[16.6667%] left-[16.6667%] hidden h-px bg-border xl:block"
              />
              {PASSOS.map((passo, indice) => (
                <li key={passo.titulo} className="relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 xl:block">
                  <span className="relative z-10 inline-flex size-10 items-center justify-center rounded-full border border-border-input bg-surface text-xs font-semibold tabular-nums text-primary xl:mx-auto xl:mb-3">
                    {String(indice + 1).padStart(2, "0")}
                  </span>
                  {indice < PASSOS.length - 1 ? (
                    <span aria-hidden="true" className="absolute top-10 bottom-[-1.5rem] left-5 w-px bg-border xl:hidden" />
                  ) : null}
                  <article className="h-full rounded-lg border border-border bg-background p-5 sm:p-6">
                    <span className="inline-flex size-10 items-center justify-center rounded-md bg-primary-soft text-primary">
                      <Icone icone={passo.icone} />
                    </span>
                    <h3 className="mt-4 text-xl font-semibold">{passo.titulo}</h3>
                    <p className="mt-2 text-base text-muted">{passo.texto}</p>
                    <RecortePasso tipo={passo.tipo} />
                  </article>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="produto" aria-labelledby="titulo-produto" className="scroll-mt-20">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold tracking-[0.14em] text-primary uppercase">Produto</p>
              <h2 id="titulo-produto" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                Capacidade para comparar sem perder a origem.
              </h2>
              <p className="mt-4 max-w-2xl text-base text-muted">
                O produto organiza o histórico como referência. Ele não transforma uma aproximação em resposta
                definitiva.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
              {CAPACIDADES.map((capacidade) => (
                <article
                  key={capacidade.titulo}
                  className={`rounded-lg border border-border bg-surface p-5 sm:p-6 ${capacidade.classe}`}
                >
                  <span className="inline-flex size-10 items-center justify-center rounded-md bg-primary-soft text-primary">
                    <Icone icone={capacidade.icone} />
                  </span>
                  <h3 className="mt-4 text-xl font-semibold">{capacidade.titulo}</h3>
                  <p className="mt-2 max-w-2xl text-base text-muted">{capacidade.texto}</p>
                  <VisualCapacidade tipo={capacidade.tipo} />
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="seguranca" aria-labelledby="titulo-seguranca" className="scroll-mt-20 border-y border-border bg-surface">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid gap-10 xl:grid-cols-[0.8fr_1.2fr] xl:gap-16">
              <div>
                <p className="text-xs font-semibold tracking-[0.14em] text-primary uppercase">Segurança</p>
                <h2 id="titulo-seguranca" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                  Acesso e processamento com regras claras.
                </h2>
                <p className="mt-4 max-w-xl text-base text-muted">
                  As garantias dependem do vínculo da pessoa, da empresa ativa e da infraestrutura configurada.
                </p>
              </div>

              <div className="grid gap-4">
                <article className="rounded-lg border border-border bg-background p-5">
                  <div className="flex gap-4">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                      <LockKeyhole aria-hidden="true" className="size-5" strokeWidth={1.75} />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold">Acesso por vínculo</h3>
                      <p className="mt-2 text-base text-muted">
                        Pessoas acessam apenas empresas às quais estão vinculadas. O servidor valida a empresa ativa
                        antes de liberar os dados protegidos.
                      </p>
                    </div>
                  </div>
                </article>

                <article className="rounded-lg border border-border bg-background p-5">
                  <div className="flex gap-4">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                      <ShieldCheck aria-hidden="true" className="size-5" strokeWidth={1.75} />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold">Infraestrutura configurada</h3>
                      <p className="mt-2 text-base text-muted">
                        A leitura de arquivos e a transcrição de áudio acontecem na infraestrutura configurada do
                        Traço.
                      </p>
                    </div>
                  </div>
                </article>

                <article className="rounded-lg border border-border bg-background p-5">
                  <div className="flex gap-4">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                      <FileSearch aria-hidden="true" className="size-5" strokeWidth={1.75} />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold">Recursos externos sob aprovação</h3>
                      <p className="mt-2 text-base text-muted">
                        Recursos externos de IA dependem da configuração e da aprovação da empresa.
                      </p>
                    </div>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="titulo-limites">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:px-8 xl:grid-cols-[0.8fr_1.2fr] xl:items-start xl:gap-16">
            <div>
              <p className="text-xs font-semibold tracking-[0.14em] text-primary uppercase">Limites</p>
              <h2 id="titulo-limites" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                Referência histórica não substitui engenharia.
              </h2>
              <p className="mt-4 max-w-xl text-base text-muted">
                O Traço apoia a análise. A responsabilidade técnica permanece com as pessoas habilitadas.
              </p>
            </div>

            <ul className="grid gap-3 sm:grid-cols-2">
              {[
                "Não dimensiona estruturas.",
                "Não recomenda solução de engenharia.",
                "Não presume um valor quando a informação está ausente.",
                "A decisão final é do profissional responsável.",
              ].map((limite) => (
                <li key={limite} className="flex min-h-20 items-start gap-3 rounded-lg border border-border bg-surface p-4">
                  <X aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.75} />
                  <span className="font-medium text-foreground">{limite}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" aria-labelledby="titulo-faq" className="scroll-mt-20 border-y border-border bg-surface">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:px-8 xl:grid-cols-[0.7fr_1.3fr] xl:gap-16">
            <div>
              <p className="text-xs font-semibold tracking-[0.14em] text-primary uppercase">FAQ</p>
              <h2 id="titulo-faq" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                Perguntas frequentes.
              </h2>
              <p className="mt-4 max-w-md text-base text-muted">
                Respostas diretas sobre o escopo atual do produto.
              </p>
            </div>

            <div className="divide-y divide-border border-y border-border">
              {PERGUNTAS.map((item) => (
                <details key={item.pergunta} className="group">
                  <summary
                    className={`flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-4 font-semibold text-foreground hover:text-primary [&::-webkit-details-marker]:hidden ${FOCO}`}
                  >
                    <span>{item.pergunta}</span>
                    <CircleHelp
                      aria-hidden="true"
                      className="size-5 shrink-0 text-muted group-open:text-primary"
                      strokeWidth={1.75}
                    />
                  </summary>
                  <p className="max-w-3xl pb-5 pr-8 text-base text-muted">{item.resposta}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="titulo-final" className="bg-foreground text-background">
          <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:px-8 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 id="titulo-final" className="max-w-3xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                Use o histórico da empresa como ponto de partida para o próximo orçamento.
              </h2>
              <p className="mt-3 max-w-2xl text-base opacity-80">
                Pesquise, compare e preserve a origem de cada referência.
              </p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link
                href="/cadastro"
                className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover sm:w-auto ${FOCO}`}
              >
                Solicitar acesso
                <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.75} />
              </Link>
              <Link
                href="/login"
                className={`inline-flex min-h-11 w-full items-center justify-center rounded-md border border-background bg-transparent px-5 font-semibold text-background hover:bg-background hover:text-foreground sm:w-auto ${FOCO}`}
              >
                Entrar
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8 xl:flex-row xl:items-center xl:justify-between">
          <Link
            href="/"
            aria-label="Traço — página inicial"
            className={`inline-flex min-h-10 w-fit items-center rounded-md ${FOCO}`}
          >
            <Logo />
          </Link>

          <nav aria-label="Links do rodapé" className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href="/termos" className={`rounded-sm font-medium text-muted hover:text-foreground ${FOCO}`}>
              Termos
            </Link>
            <Link href="/login" className={`rounded-sm font-medium text-muted hover:text-foreground ${FOCO}`}>
              Entrar
            </Link>
            <Link href="/cadastro" className={`rounded-sm font-medium text-primary hover:underline ${FOCO}`}>
              Solicitar acesso
            </Link>
          </nav>

          <p className="text-xs text-muted">Feito no HackaLucas · Jornada de Inovação Aberta.</p>
        </div>
      </footer>
    </div>
  );
}
