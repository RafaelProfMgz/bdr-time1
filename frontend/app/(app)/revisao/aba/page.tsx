import { Suspense } from "react";
import { RevisaoDaAba } from "@/components/revisao/RevisaoDaAba";

export default function PaginaRevisaoDaAba() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Carregando…
        </p>
      }
    >
      <RevisaoDaAba />
    </Suspense>
  );
}
