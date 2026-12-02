import { Moeda, Numero, casasPara } from "@/components/historico/comum";
import { NaoIdentificado } from "@/components/ui";
import { ROTULO_ALERTA, type Alerta, type LinhaDaAba } from "@/lib/revisao";

/** Barra de progresso da aba: linhas já revisadas sobre o total. */
export function ProgressoDaAba({ revisadas, total, rotulo }: { revisadas: number; total: number; rotulo: string }) {
  const percentual = total > 0 ? Math.round((revisadas / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={rotulo}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={revisadas}
        aria-valuetext={`${revisadas} de ${total}`}
        className="h-2 w-full min-w-24 overflow-hidden rounded-full bg-surface-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `${percentual}%` }}
        />
      </div>
      <span className="text-xs whitespace-nowrap text-muted tabular-nums">
        {revisadas} de {total}
      </span>
    </div>
  );
}

export function SeloAlerta({ alerta }: { alerta: Alerta }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-warning px-2 py-0.5 text-xs font-medium whitespace-nowrap text-warning">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {ROTULO_ALERTA[alerta]}
    </span>
  );
}

/** Linhas de uma aba como estão na planilha de origem, com os alertas ao lado. Abaixo de 760 px viram cartões. */
export function TabelaDeLinhas({ titulo, linhas }: { titulo: string; linhas: LinhaDaAba[] }) {
  return (
    <div className="overflow-x-auto max-[759px]:overflow-visible max-[759px]:px-3">
      <table className="tabela-cartoes w-full min-w-[56rem] text-left text-sm max-[759px]:min-w-0">
        <caption className="sr-only">{titulo}</caption>
        <thead className="bg-surface-muted text-xs text-muted">
          <tr>
            <th scope="col" className="h-10 px-3 font-medium">Linha</th>
            <th scope="col" className="h-10 px-3 font-medium">Descrição</th>
            <th scope="col" className="h-10 px-3 font-medium">Unidade</th>
            <th scope="col" className="h-10 px-3 text-right font-medium">Quantidade</th>
            <th scope="col" className="h-10 px-3 text-right font-medium">Valor unitário</th>
            <th scope="col" className="h-10 px-3 text-right font-medium">Total</th>
            <th scope="col" className="h-10 px-3 font-medium">Alertas</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={`${l.tabela}-${l.id}`} className="border-t border-border align-top">
              <td data-label="Linha" className="px-3 py-1.5 font-mono text-xs whitespace-nowrap">{l.linha}</td>
              <td data-label="Descrição" className="px-3 py-1.5">{l.descricao.trim() ? l.descricao : <NaoIdentificado />}</td>
              <td data-label="Unidade" className="px-3 py-1.5">{l.unidade ? l.unidade : <NaoIdentificado />}</td>
              <td data-label="Quantidade" className="px-3 py-1.5 text-right"><Numero valor={l.quantidade} casas={casasPara(l.quantidade)} /></td>
              <td data-label="Valor unitário" className="px-3 py-1.5 text-right"><Moeda valor={l.valor} /></td>
              <td data-label="Total" className="px-3 py-1.5 text-right"><Moeda valor={l.total} /></td>
              <td data-label="Alertas" className="px-3 py-1.5">
                <span className="flex flex-wrap gap-1">
                  {l.alertas.map((a) => (
                    <SeloAlerta key={a} alerta={a} />
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
