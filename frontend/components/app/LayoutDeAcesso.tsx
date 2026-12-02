import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import "@/app/acesso.css";

export function LayoutDeAcesso({ titulo, descricao, pontos, amplo = false, children }: {
  titulo: string;
  descricao?: string;
  pontos: readonly string[];
  amplo?: boolean;
  children: ReactNode;
}) {
  return (
    <main data-acesso="" className={`grid flex-1 ${amplo ? "lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" : "lg:grid-cols-2"}`}>
      <section aria-labelledby="titulo-introducao" className="quadriculado-noite relative hidden overflow-hidden lg:flex">
        <PlantaDeFundo />
        <div className="relative mx-auto flex w-full max-w-xl flex-col px-10 py-12 xl:px-16">
          <Link href="/" aria-label="TRAÇO, ir para a página inicial" className="acesso-logo self-start rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-noite-foreground">
            <Logo animar />
          </Link>
          <div className="my-auto py-14">
            <h2 id="titulo-introducao" className="acesso-titulo titulo-display text-[clamp(2.25rem,3.4vw,3.5rem)] text-noite-foreground">
              {titulo}
            </h2>
            {descricao ? <p className="mt-6 max-w-prose text-base leading-relaxed text-noite-muted">{descricao}</p> : null}
            <ul className="mt-10 flex flex-col border-t border-noite-border">
              {pontos.map((ponto) => (
                <li key={ponto} className="flex items-center gap-4 border-b border-noite-border py-3.5 text-noite-foreground">
                  <span aria-hidden="true" className="h-px w-6 shrink-0 bg-accent" />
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

/** Corte de um galpão em traço de desenho técnico, que se desenha uma vez (decorativo). */
function PlantaDeFundo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 600 300" className="acesso-planta pointer-events-none absolute -right-24 bottom-10 w-[min(42rem,110%)]">
      <path d="M40 250H560M80 250V140L300 60l220 80v110M80 140h440M300 60v190M150 250v-70h70v70M380 250v-70h70v70" />
      <path d="M40 280H560M40 272v16M560 272v16" />
      <path d="M20 250V60M12 60h16M12 250h16" />
    </svg>
  );
}
