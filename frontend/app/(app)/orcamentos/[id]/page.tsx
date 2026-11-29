import { Suspense, ViewTransition } from "react";
import { CarregandoDetalheOrcamento, DetalheOrcamento } from "./DetalheOrcamento";

export default function PaginaOrcamento() {
  return (
    <ViewTransition
      enter={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      exit={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      default="none"
    >
      <Suspense fallback={<CarregandoDetalheOrcamento />}>
        <DetalheOrcamento />
      </Suspense>
    </ViewTransition>
  );
}
