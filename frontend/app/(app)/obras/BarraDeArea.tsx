"use client";

import { useEffect, useRef } from "react";
import { Valor } from "@/components/ui";

/** Área em m² com uma barra proporcional à maior obra da lista. Cresce uma vez ao montar, salvo com movimento reduzido. */
export function BarraDeArea({ area, maxima }: { area: number | null; maxima: number }) {
  const barra = useRef<HTMLSpanElement>(null);
  const proporcao = area !== null && maxima > 0 ? Math.max(0.02, Math.min(1, area / maxima)) : 0;

  useEffect(() => {
    const el = barra.current;
    if (!el || proporcao === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animacao = el.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
      duration: 420,
      easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    });
    return () => animacao.cancel();
  }, [proporcao]);

  return (
    <span className="flex items-center gap-2.5">
      {proporcao > 0 ? (
        <span aria-hidden="true" className="block h-2 w-24 shrink-0 overflow-hidden rounded-full bg-surface-muted">
          <span
            ref={barra}
            className="block h-full origin-left rounded-full bg-primary"
            style={{ width: `${proporcao * 100}%` }}
          />
        </span>
      ) : null}
      <Valor valor={area} unidade="m²" casas={0} />
    </span>
  );
}
