import { Suspense } from "react";
import { CarregandoDetalheObra, DetalheObra } from "./DetalheObra";

export default function PaginaObra() {
  return (
    <Suspense fallback={<CarregandoDetalheObra />}>
      <DetalheObra />
    </Suspense>
  );
}
