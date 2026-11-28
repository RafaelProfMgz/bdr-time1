import { Suspense } from "react";
import { DetalheObra } from "./DetalheObra";

export default function PaginaObra() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Carregando…
        </p>
      }
    >
      <DetalheObra />
    </Suspense>
  );
}
