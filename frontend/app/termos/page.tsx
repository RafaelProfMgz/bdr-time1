import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { card } from "@/components/ui";
import { BarraDeLeitura, IndiceDeTermos } from "./IndiceDeTermos";
import { SECOES_TERMOS, TERMOS_DATA, TERMOS_VERSAO } from "@/lib/termos";

export const metadata: Metadata = {
  title: "Termos de Uso | TRAÇO",
  description: "Condições de uso da plataforma TRAÇO.",
};

export default function Termos() {
  return (
    <main className="flex flex-1 justify-center gap-10 p-4 py-10">
      <BarraDeLeitura />
      <aside className="sticky top-6 hidden w-64 shrink-0 self-start lg:block">
        <IndiceDeTermos titulos={SECOES_TERMOS.map((s) => s.titulo)} />
      </aside>
      <article className={`${card} w-full max-w-3xl p-6 sm:p-10`}>
        <Link href="/" aria-label="TRAÇO, ir para a página inicial">
          <Logo />
        </Link>
        <h1 className="mt-8 text-3xl font-semibold tracking-tight">Termos de Uso</h1>
        <p className="mt-2 text-muted">
          Versão <span className="font-mono">{TERMOS_VERSAO}</span> · vigente desde {TERMOS_DATA}
        </p>
        <p role="note" className="mt-4 rounded-md border border-warning/40 bg-warning-bg px-3 py-2 text-xs text-warning">
          Modelo genérico para o MVP. Antes do uso comercial, o texto deve ser revisado pelo jurídico.
        </p>

        <nav aria-label="Seções dos termos" className="mt-8 lg:hidden">
          <ol className="grid gap-1 text-sm sm:grid-cols-2">
            {SECOES_TERMOS.map((s, i) => (
              <li key={s.titulo}>
                <a href={`#secao-${i + 1}`} className="text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  {s.titulo}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-8 flex flex-col gap-8">
          {SECOES_TERMOS.map((s, i) => (
            <section key={s.titulo} id={`secao-${i + 1}`} aria-labelledby={`titulo-secao-${i + 1}`} className="scroll-mt-6">
              <h2 id={`titulo-secao-${i + 1}`} className="text-lg font-semibold">{s.titulo}</h2>
              <div className="mt-2 flex max-w-prose flex-col gap-3 text-base leading-relaxed">
                {s.paragrafos.map((p) => <p key={p}>{p}</p>)}
              </div>
            </section>
          ))}
        </div>

        <p className="mt-10 border-t border-border pt-6 text-sm text-muted">
          <Link href="/cadastro" className="font-medium text-primary underline-offset-2 hover:underline">Voltar ao cadastro</Link>
          {" · "}
          <Link href="/" className="font-medium text-primary underline-offset-2 hover:underline">Página inicial</Link>
        </p>
      </article>
    </main>
  );
}
