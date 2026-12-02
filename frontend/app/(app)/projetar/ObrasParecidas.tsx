import type { ObraSemelhante } from "@/lib/tipos";
import { formatarNumero } from "@/lib/formato";
import { BarraSemelhanca } from "./BarraSemelhanca";

const LIMITE = 3;

function detalhe({ obra }: ObraSemelhante) {
  return [
    obra.area !== null ? `${formatarNumero(obra.area, 0)} m²` : null,
    obra.tipologia,
    obra.ano ? String(obra.ano) : null,
  ].filter(Boolean).join(", ");
}

/** As obras mais parecidas do resultado, cada uma com a barra de semelhança. */
export function ObrasParecidas({ semelhantes }: { semelhantes: ObraSemelhante[] }) {
  const mostradas = semelhantes.slice(0, LIMITE);
  if (!mostradas.length) return null;
  return (
    <section aria-label="Obras parecidas" className="rounded-lg border border-border bg-surface px-4">
      <ul className="divide-y divide-border">
        {mostradas.map((s) => (
          <li key={s.obra.id} className="grid gap-1.5 py-3.5">
            <strong className="wrap-anywhere">{s.obra.nome}</strong>
            <BarraSemelhanca nome={s.obra.nome} valor={s.similaridade} />
            <span className="text-sm text-muted wrap-anywhere">{detalhe(s)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
