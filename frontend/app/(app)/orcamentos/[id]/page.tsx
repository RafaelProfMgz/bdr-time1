import { Suspense } from "react";
import { CarregandoDetalheOrcamento, DetalheOrcamento } from "./DetalheOrcamento";

export default function PaginaOrcamento() {
  return (
    <Suspense fallback={<CarregandoDetalheOrcamento />}>
      <DetalheOrcamento />
    </Suspense>
  );
}
