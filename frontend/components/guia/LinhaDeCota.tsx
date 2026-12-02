import type { CSSProperties } from "react";

/** Trilho de etapas do orçamento. O marcador "Você está aqui" anda uma vez ao montar (CSS). */
export function LinhaDeCota({
  etapas,
  atual,
  rotulo = "Etapas do orçamento",
}: {
  etapas: string[];
  atual: number;
  rotulo?: string;
}) {
  const estilo = { "--n": etapas.length, "--at": atual } as CSSProperties;
  return (
    <div className="linha-cota" role="group" aria-label={rotulo} style={estilo}>
      <span className="ponta ponta-e" aria-hidden="true" />
      <span className="ponta ponta-d" aria-hidden="true" />
      <span className="feito" aria-hidden="true" />
      <span className="marco" aria-hidden="true">
        Você está aqui
      </span>
      <ol>
        {etapas.map((etapa, i) => (
          <li key={etapa} data-feito={i < atual ? "" : undefined} aria-current={i === atual ? "step" : undefined}>
            {etapa}
            {i < atual ? <span className="sr-only"> (feito)</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
