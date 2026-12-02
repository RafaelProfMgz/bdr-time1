import { Suspense } from "react";
import { FilaDeRevisao } from "@/components/revisao/FilaDeRevisao";

export default function PaginaRevisao() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Carregando…
        </p>
      }
    >
      <FilaDeRevisao />
    </Suspense>
  );
}
