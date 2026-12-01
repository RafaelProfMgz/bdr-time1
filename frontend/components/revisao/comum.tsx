import { Moeda, Numero, casasPara } from "@/components/historico/comum";
import { NaoIdentificado } from "@/components/ui";
import { ROTULO_ALERTA, type Alerta, type LinhaDaAba } from "@/lib/revisao";

export function SeloAlerta({ alerta }: { alerta: Alerta }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-warning px-2 py-0.5 text-xs font-medium whitespace-nowrap text-warning">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {ROTULO_ALERTA[alerta]}
    </span>
  );
}

/** Linhas de uma aba como estão na planilha de origem, com os alertas ao lado. */
export function TabelaDeLinhas({ titulo, linhas }: { titulo: string; linhas: LinhaDaAba[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] text-left text-sm">
        <caption className="sr-only">{titulo}</caption>
        <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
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
              <td className="px-3 py-1.5 font-mono text-xs whitespace-nowrap">{l.linha}</td>
              <td className="px-3 py-1.5">{l.descricao.trim() ? l.descricao : <NaoIdentificado />}</td>
              <td className="px-3 py-1.5">{l.unidade ? l.unidade : <NaoIdentificado />}</td>
              <td className="px-3 py-1.5 text-right"><Numero valor={l.quantidade} casas={casasPara(l.quantidade)} /></td>
              <td className="px-3 py-1.5 text-right"><Moeda valor={l.valor} /></td>
              <td className="px-3 py-1.5 text-right"><Moeda valor={l.total} /></td>
              <td className="px-3 py-1.5">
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
