import { Suspense } from "react";
import { Comparacao } from "./Comparacao";

export default function PaginaComparacao() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Carregando…
        </p>
      }
    >
      <Comparacao />
    </Suspense>
  );
}
