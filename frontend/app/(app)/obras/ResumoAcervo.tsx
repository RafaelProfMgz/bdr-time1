import { NaoIdentificado } from "@/components/ui";
import type { ObraDoAcervo } from "@/lib/acervo";

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/**
 * Régua com três números do acervo filtrado: quantas obras, a área somada e o período.
 * Só soma o que foi identificado e diz quantas ficaram de fora; ausência nunca vira zero.
 */
export function ResumoAcervo({ obras }: { obras: ObraDoAcervo[] }) {
  const areas = obras.map((o) => (o.area_m2 === null ? null : Number(o.area_m2))).filter((a): a is number => a !== null && Number.isFinite(a));
  const anos = obras.map((o) => o.ano).filter((a): a is number => typeof a === "number");
  const semArea = obras.length - areas.length;
  const periodo = anos.length === 0 ? null : Math.min(...anos) === Math.max(...anos) ? `${anos[0]}` : `${Math.min(...anos)}–${Math.max(...anos)}`;

  return (
    <dl aria-label="Resumo das obras listadas" className="quadriculado grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-surface @2xl:grid-cols-3">
      <Item rotulo={obras.length === 1 ? "obra no acervo" : "obras no acervo"} valor={inteiro.format(obras.length)} />
      <Item
        rotulo="de área construída"
        valor={areas.length === 0 ? null : `${inteiro.format(areas.reduce((s, a) => s + a, 0))} m²`}
        detalhe={semArea > 0 && areas.length > 0 ? `soma de ${areas.length}; ${semArea} sem área identificada` : undefined}
        className="border-l border-border"
      />
      <Item
        rotulo={anos.length === obras.length ? "período das obras" : `período (${obras.length - anos.length} sem ano)`}
        valor={periodo}
        className="col-span-2 border-t border-border @2xl:col-span-1 @2xl:border-t-0 @2xl:border-l"
      />
    </dl>
  );
}

function Item({ rotulo, valor, detalhe, className = "" }: { rotulo: string; valor: string | null; detalhe?: string; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 px-5 py-4 @2xl:px-6 @2xl:py-5 ${className}`}>
      <dt className="order-2 text-sm text-muted">
        {rotulo}
        {detalhe ? <span className="block text-xs">{detalhe}</span> : null}
      </dt>
      <dd className="numero-kpi order-1 whitespace-nowrap text-[1.75rem] @3xl:text-[2.25rem]">{valor ?? <NaoIdentificado />}</dd>
    </div>
  );
}
