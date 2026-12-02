import { Suspense } from "react";
import { AreaObras } from "./AreaObras";

export default function Obras() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted">
          Carregando…
        </p>
      }
    >
      <AreaObras />
    </Suspense>
  );
}
