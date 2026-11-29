import { Suspense } from "react";
import { FichaArmazem } from "./FichaArmazem";

export default function PaginaArmazem() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Carregando…
        </p>
      }
    >
      <FichaArmazem />
    </Suspense>
  );
}
