"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { card } from "@/components/ui";

const SOMBRA = "pointer-events-none absolute inset-y-0 z-20 w-6 print:hidden";

type Props = {
  rotulo?: string;
  idRotulo?: string;
  className?: string;
  rolagem?: string;
  children: ReactNode;
};

/** Contêiner de tabela larga: rola na horizontal, avisa nas bordas que há mais conteúdo e recebe foco do teclado. */
export function TabelaRolavel({ rotulo, idRotulo, className = "", rolagem = "overflow-x-auto", children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [bordas, setBordas] = useState({ inicio: false, fim: false });

  const medir = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const inicio = el.scrollLeft > 1;
    const fim = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setBordas((b) => (b.inicio === inicio && b.fim === fim ? b : { inicio, fim }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    if (el.firstElementChild) observador.observe(el.firstElementChild);
    return () => observador.disconnect();
  }, [medir]);

  return (
    <div className={`${card} relative overflow-hidden ${className}`}>
      <div
        ref={ref}
        role="region"
        tabIndex={0}
        aria-label={rotulo}
        aria-labelledby={idRotulo}
        onScroll={medir}
        className={`${rolagem} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring`}
      >
        {children}
      </div>
      <span
        aria-hidden="true"
        className={`${SOMBRA} left-0 bg-gradient-to-r from-foreground/20 to-transparent transition-opacity duration-150 motion-reduce:transition-none ${bordas.inicio ? "opacity-100" : "opacity-0"}`}
      />
      <span
        aria-hidden="true"
        className={`${SOMBRA} right-0 bg-gradient-to-l from-foreground/20 to-transparent transition-opacity duration-150 motion-reduce:transition-none ${bordas.fim ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
