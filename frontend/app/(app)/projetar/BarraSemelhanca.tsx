/** Barra de semelhança com o número em texto. A largura cresce uma vez ao aparecer (CSS). */
export function BarraSemelhanca({ nome, valor }: { nome: string; valor: number }) {
  const faixa = valor >= 80 ? "alta" : valor >= 50 ? "média" : "baixa";
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm">
        <strong className="tabular-nums">{valor}%</strong> parecida
        <span className="sr-only">, semelhança {faixa}</span>
      </p>
      <div
        role="progressbar"
        aria-valuenow={valor}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Quanto ${nome} é parecida com o pedido`}
        className="h-1.5 overflow-hidden rounded-full bg-border"
      >
        <i
          className="block h-full origin-left rounded-full bg-primary motion-safe:animate-[barra-montar_600ms_cubic-bezier(0.22,0.9,0.24,1)_both]"
          style={{ width: `${Math.max(0, Math.min(100, valor))}%` }}
        />
      </div>
    </div>
  );
}
