import { Suspense } from "react";
import { FichaFornecedor } from "./FichaFornecedor";

export default function PaginaFornecedor() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Carregando…
        </p>
      }
    >
      <FichaFornecedor />
    </Suspense>
  );
}
