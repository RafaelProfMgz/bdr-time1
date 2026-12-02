import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import "@/app/acesso.css";

export function LayoutDeAcesso({ titulo, sobretitulo, descricao, pontos, amplo = false, children }: {
  titulo: string;
  sobretitulo?: string;
  descricao?: string;
  pontos: readonly string[];
  amplo?: boolean;
  children: ReactNode;
}) {
  return (
    <main data-acesso="" className={`grid flex-1 ${amplo ? "lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" : "lg:grid-cols-2"}`}>
      <section aria-labelledby="titulo-introducao" className="relative hidden overflow-hidden border-r border-border bg-surface lg:flex">
        <div aria-hidden="true" className="acesso-luz pointer-events-none absolute inset-0" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-[size:48px_48px] opacity-60 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
        <div className="relative mx-auto flex w-full max-w-xl flex-col px-10 py-12 xl:px-16">
          <Link href="/" aria-label="TRAÇO, ir para a página inicial" className="self-start rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            <Logo animar />
          </Link>
          <div className="my-auto py-14">
            {sobretitulo ? <p className="mb-5 text-xs font-semibold tracking-[0.14em] text-primary uppercase">{sobretitulo}</p> : null}
            <h2 id="titulo-introducao" className="acesso-titulo text-4xl leading-tight font-semibold tracking-tight text-balance xl:text-5xl">
              {titulo}
            </h2>
            {descricao ? <p className="mt-5 max-w-prose text-base leading-relaxed text-muted">{descricao}</p> : null}
            <ul className="mt-8 flex flex-col gap-3 text-muted">
              {pontos.map((ponto) => (
                <li key={ponto} className="flex items-start gap-3">
                  <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-accent shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_18%,transparent)]" />
                  {ponto}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="titulo-formulario" className="flex min-w-0 items-center justify-center px-4 py-8 sm:p-8 xl:p-10">
        {children}
      </section>
    </main>
  );
}
