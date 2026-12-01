import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SeletorTema } from "@/components/app/SeletorTema";
import { AcessoApp, CriarConta } from "@/components/landing/AcessoApp";
import { Logo } from "@/components/Logo";
import "./(app)/tema.css";

export const metadata: Metadata = {
  title: "TRAÇO | O histórico da obra a serviço do próximo orçamento",
  description:
    "O TRAÇO não orça a obra. Ele entrega o histórico para o orçamentista orçar mais rápido: obras semelhantes, quantitativos e a origem de cada número.",
};

const PASSOS = [
  {
    titulo: "Descreva o pedido",
    texto:
      "Escreva, anexe o arquivo do cliente (PDF, planilha, texto) ou grave um áudio. O TRAÇO lê tipologia, área, capacidade, dimensões, local e fundação.",
  },
  {
    titulo: "Veja as obras semelhantes",
    texto:
      "Ele compara o pedido com o acervo revisado e mostra as obras mais parecidas, campo a campo, com a diferença em cada medida.",
  },
  {
    titulo: "Monte o orçamento com origem",
    texto:
      "Os materiais das referências aparecem com média, mediana e moda. Você escolhe, ajusta e salva. Cada número leva junto a obra, o arquivo e a linha de onde veio.",
  },
];

const PRINCIPIOS = [
  {
    titulo: "Todo número tem origem",
    texto: "Obra, arquivo, revisão, aba e linha. Clicou no valor, sabe de onde ele saiu.",
    icone: <path d="M9 12h6M9 16h6M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" />,
  },
  {
    titulo: "Nada é presumido",
    texto: "Dado que não existe aparece como “não identificado”. Nunca vira média, zero ou estimativa.",
    icone: <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />,
  },
  {
    titulo: "Revisão humana primeiro",
    texto: "O que é extraído dos projetos só entra na base consultável depois que uma pessoa aprova.",
    icone: <path d="M20 6 9 17l-5-5" />,
  },
  {
    titulo: "O acervo fica com a empresa",
    texto: "Arquivos, áudios e planilhas são lidos no próprio servidor. Nada vai para serviços externos não aprovados.",
    icone: <path d="M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6zM9 12l2 2 4-4" />,
  },
];

const NAO_FAZ = [
  "Não orça a obra sozinho: entrega o histórico para o orçamentista orçar mais rápido.",
  "Não dimensiona estruturas.",
  "Não recomenda solução de engenharia.",
  "Não substitui o julgamento do orçamentista.",
];

function Icone({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary-soft text-primary">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="size-5">
        {children}
      </svg>
    </span>
  );
}

/** Ilustração do produto. Valores fictícios, marcados como exemplo. */
function Exemplo() {
  return (
    <figure className="relative">
      <div className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5">
        <div className="ml-auto max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">
          Armazém graneleiro de 4.800 m², 60 mil t, estaca hélice contínua
        </div>
        <div className="mt-4 rounded-lg border border-border">
          <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2">
            <div>
              <p className="text-sm font-semibold">Armazém graneleiro · Obra A</p>
              <p className="text-xs text-muted">5.000 m² · 62.000 t · estaca hélice contínua</p>
            </div>
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">92%</span>
          </div>
          <dl className="divide-y divide-border text-sm">
            {[
              ["Concreto fck 30 MPa", "1.180,00", "m³", "linha 18"],
              ["Aço CA-50", "96.400,00", "kg", "linha 22"],
              ["Estaca hélice Ø 50 cm", "3.240,00", "m", "linha 9"],
            ].map(([item, qtd, un, linha]) => (
              <div key={item} className="flex items-baseline justify-between gap-3 px-3 py-2">
                <dt className="min-w-0">
                  <span className="block truncate">{item}</span>
                  <span className="block font-mono text-xs text-muted">ORC_R02.xlsx · aba Orçamento · {linha}</span>
                </dt>
                <dd className="shrink-0 tabular-nums">
                  {qtd} <span className="text-muted">{un}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <figcaption className="mt-2 text-center text-xs text-muted">Exemplo ilustrativo, com valores fictícios.</figcaption>
    </figure>
  );
}

export default function Inicio() {
  return (
    <div className="app-shell flex min-h-full flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <a
          href="#conteudo"
          className="sr-only rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
        >
          Pular para o conteúdo
        </a>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Logo />
          <nav aria-label="Seções" className="hidden items-center gap-1 md:flex">
            {[
              ["#como-funciona", "Como funciona"],
              ["#principios", "Princípios"],
              ["#limites", "O que não faz"],
            ].map(([href, rotulo]) => (
              <a key={href} href={href} className="rounded-md px-3 py-1.5 font-medium text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                {rotulo}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <SeletorTema />
            <AcessoApp variante="pequeno" />
          </div>
        </div>
      </header>

      <main id="conteudo" tabIndex={-1} className="flex-1 outline-none">
        {/* Hero */}
        <section aria-labelledby="titulo-principal" className="relative overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-[size:48px_48px] opacity-40 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:py-24 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <p className="text-xs font-semibold tracking-[0.14em] text-primary uppercase">Orçamentos inteligentes</p>
              <h1 id="titulo-principal" className="mt-4 text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
                Do pedido do cliente{" "}
                <span className="text-primary">ao orçamento em minutos.</span>
              </h1>
              <p className="mt-6 max-w-prose text-base text-muted sm:text-lg">
                O acervo de obras executadas vira uma base pesquisável. Você descreve o pedido e encontra obras
                semelhantes, quantitativos e taxas, com a origem de cada valor, sem abrir pasta por pasta no servidor.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <AcessoApp />
                <CriarConta />
                <a href="#como-funciona" className="inline-flex h-10 items-center rounded-md px-4 font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  Ver como funciona
                </a>
              </div>
            </div>
            <Exemplo />
          </div>
        </section>

        {/* Problema */}
        <section aria-labelledby="titulo-problema" className="border-y border-border bg-surface">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 lg:grid-cols-[1fr_1.4fr]">
            <h2 id="titulo-problema" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              O histórico existe. O difícil é achar.
            </h2>
            <div className="flex flex-col gap-4 text-base text-muted">
              <p>
                Para estimar um armazém, um silo ou uma unidade industrial, o orçamentista recorre a obras anteriores:
                a fundação de uma, a taxa de aço de outra, o piso de uma terceira.
              </p>
              <p>
                Hoje isso significa lembrar quais obras se parecem, abrir desenhos, memoriais e planilhas, comparar
                medidas à mão e recalcular taxas. Leva tempo, depende de quem conhece o acervo, e o cliente espera.
              </p>
            </div>
          </div>
        </section>

        {/* Como funciona */}
        <section id="como-funciona" aria-labelledby="titulo-como" className="scroll-mt-4">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
            <h2 id="titulo-como" className="text-2xl font-semibold tracking-tight sm:text-3xl">Como funciona</h2>
            <p className="mt-2 max-w-prose text-muted">Do pedido do cliente à sugestão de orçamento, em três passos.</p>
            <ol className="mt-10 grid gap-6 md:grid-cols-3">
              {PASSOS.map((p, i) => (
                <li key={p.titulo} className="relative rounded-lg border border-border bg-surface p-6">
                  <span aria-hidden="true" className="tabular-nums text-3xl font-semibold text-primary">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="mt-3 text-lg font-semibold">{p.titulo}</h3>
                  <p className="mt-2 text-muted">{p.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Princípios */}
        <section id="principios" aria-labelledby="titulo-principios" className="scroll-mt-4 border-y border-border bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
            <h2 id="titulo-principios" className="text-2xl font-semibold tracking-tight sm:text-3xl">Rastreável por princípio</h2>
            <p className="mt-2 max-w-prose text-muted">Referência sem origem não serve para orçamento. Por isso o TRAÇO segue quatro regras.</p>
            <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {PRINCIPIOS.map((p) => (
                <li key={p.titulo} className="flex flex-col gap-3">
                  <Icone>{p.icone}</Icone>
                  <h3 className="text-base font-semibold">{p.titulo}</h3>
                  <p className="text-muted">{p.texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Limites */}
        <section id="limites" aria-labelledby="titulo-limites" className="scroll-mt-4">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:py-20 lg:grid-cols-2 lg:items-center">
            <div>
              <h2 id="titulo-limites" className="text-2xl font-semibold tracking-tight sm:text-3xl">O que o TRAÇO não faz</h2>
              <p className="mt-2 max-w-prose text-muted">
                Ele apresenta referências históricas. A decisão técnica continua com quem orça e com a engenharia.
              </p>
            </div>
            <ul className="flex flex-col gap-3">
              {NAO_FAZ.map((t) => (
                <li key={t} className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 font-medium">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-5 shrink-0 text-primary">
                    <circle cx="12" cy="12" r="9" />
                    <path d="m15 9-6 6M9 9l6 6" />
                  </svg>
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Chamada final */}
        <section aria-labelledby="titulo-final" className="border-y border-border bg-foreground text-background">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-16 sm:py-20 md:flex-row md:items-center md:justify-between">
            <h2 id="titulo-final" className="max-w-2xl text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              O histórico da obra a serviço do próximo orçamento.
            </h2>
            <AcessoApp />
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-muted">
          <Logo className="scale-90" />
          <p>Feito no HackaLucas · Jornada de Inovação Aberta. Desafio: Orçamentos Inteligentes.</p>
        </div>
      </footer>
    </div>
  );
}
