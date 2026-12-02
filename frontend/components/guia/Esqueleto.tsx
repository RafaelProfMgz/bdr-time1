import type { CSSProperties } from "react";

/** Bloco de carregamento com o formato do conteúdo que vai chegar. Decorativo para leitores de tela. */
export function Esqueleto({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" className={`esqueleto ${className}`} style={style} />;
}
