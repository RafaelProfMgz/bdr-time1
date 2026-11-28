import { Suspense } from "react";
import { DetalheOrcamento } from "./DetalheOrcamento";

export default function PaginaOrcamento() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Carregando…
        </p>
      }
    >
      <DetalheOrcamento />
    </Suspense>
  );
}
