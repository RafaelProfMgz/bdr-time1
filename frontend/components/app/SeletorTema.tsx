"use client";

import type { ReactNode } from "react";
import { aplicarTema, useTema, type Tema } from "@/lib/tema";

const OPCOES: { valor: Tema; rotulo: string; icone: ReactNode }[] = [
  {
    valor: "claro",
    rotulo: "Claro",
    icone: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  },
  {
    valor: "escuro",
    rotulo: "Escuro",
    icone: <path d="M20.5 14.1A8.5 8.5 0 1 1 9.9 3.5a6.6 6.6 0 0 0 10.6 10.6z" />,
  },
  {
    valor: "sistema",
    rotulo: "Sistema",
    icone: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
  },
];

/** Escolha do tema: claro, escuro ou seguir o sistema. Grupo de rádio acessível. */
export function SeletorTema({ comRotulo = false, className = "" }: { comRotulo?: boolean; className?: string }) {
  const tema = useTema();
  return (
    <div role="radiogroup" aria-label="Tema" className={`inline-flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5 ${className}`}>
      {OPCOES.map((o) => {
        const ativo = tema === o.valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={ativo}
            aria-label={comRotulo ? undefined : `Tema ${o.rotulo.toLowerCase()}`}
            title={`Tema ${o.rotulo.toLowerCase()}`}
            onClick={() => aplicarTema(o.valor)}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${comRotulo ? "px-3" : "w-8"} ${ativo ? "bg-surface-muted text-foreground" : "text-muted hover:text-foreground"}`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="size-4">
              {o.icone}
            </svg>
            {comRotulo ? o.rotulo : null}
          </button>
        );
      })}
    </div>
  );
}
