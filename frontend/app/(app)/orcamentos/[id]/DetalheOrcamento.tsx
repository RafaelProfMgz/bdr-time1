"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { AvisoHistorico, botao, card, Fonte, NaoIdentificado, Valor } from "@/components/ui";
import { useOrcamentos } from "@/lib/armazenamento";
import { NOME_ESTATISTICA } from "@/lib/estatistica";
import { casasDaUnidade, formatarData, formatarMoeda } from "@/lib/formato";

/** Orçamento salvo (M14), reaberto com os mesmos itens, e exportação em PDF (M15). */
export function DetalheOrcamento() {
  const { id } = useParams<{ id: string }>();
  const orcamentos = useOrcamentos();

  if (orcamentos === undefined) {
    return (
      <p role="status" className="text-muted">
        Carregando…
      </p>
    );
  }

  const o = orcamentos.find((x) => x.id === id);
  if (!o) {
    return (
      <div className={`${card} max-w-2xl p-4`}>
        <p className="font-semibold">Orçamento não encontrado</p>
        <p className="mt-1 text-muted">Ele pode ter sido salvo em outro navegador. Volte ao dashboard.</p>
        <Link href="/dashboard" className={`${botao.secundario} mt-3`}>
          Ir ao dashboard
        </Link>
      </div>
    );
  }

  const comCusto = o.itens.filter((i) => i.custoUnitario !== null);
  const total = comCusto.reduce((s, i) => s + i.quantidade * (i.custoUnitario ?? 0), 0);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="no-print text-xs text-muted">
            <Link href="/dashboard" className="text-primary hover:underline">
              Dashboard
            </Link>{" "}
            / Orçamento
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">{o.nome}</h1>
          <p className="mt-1 text-muted">
            Salvo por {o.autor} em {formatarData(o.criadoEm)}
          </p>
        </div>
        <div className="no-print flex gap-2">
          <Link href="/projetar" className={botao.secundario}>
            Novo planejamento
          </Link>
          <button type="button" onClick={() => window.print()} className={botao.primario}>
            Exportar PDF
          </button>
        </div>
      </div>

      <AvisoHistorico />

      <section aria-labelledby="titulo-pedido" className={`${card} p-4`}>
        <h2 id="titulo-pedido" className="text-base font-semibold">
          Pedido
        </h2>
        <p className="mt-1 max-w-prose whitespace-pre-wrap">{o.pedido}</p>
        <h3 className="mt-4 text-base font-semibold">Obras de referência</h3>
        <ul className="mt-1 flex flex-wrap gap-2">
          {o.obrasReferencia.map((r) => (
            <li key={r.id} className="rounded-full bg-surface-muted px-3 py-1 text-xs">
              {r.nome} · <span className="font-mono tabular-nums">{r.similaridade}%</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="titulo-itens" className="flex flex-col gap-3">
        <h2 id="titulo-itens" className="text-xl font-semibold">
          Itens ({o.itens.length})
        </h2>
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full min-w-[52rem] text-left">
            <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
              <tr>
                <th className="h-10 px-3 font-medium">Material</th>
                <th className="h-10 px-3 text-right font-medium">Quantidade</th>
                <th className="h-10 px-3 text-right font-medium">Custo unit.</th>
                <th className="h-10 px-3 text-right font-medium">Total</th>
                <th className="h-10 px-3 font-medium">Base e origem</th>
              </tr>
            </thead>
            <tbody>
              {o.itens.map((i) => (
                <tr key={i.chave} className="border-t border-border align-top">
                  <td className="px-3 py-2 font-medium">{i.descricao}</td>
                  <td className="px-3 py-2 text-right">
                    <Valor valor={i.quantidade} unidade={i.unidade} casas={casasDaUnidade(i.unidade)} />
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {i.custoUnitario === null ? <NaoIdentificado /> : formatarMoeda(i.custoUnitario)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {i.custoUnitario === null ? <NaoIdentificado /> : formatarMoeda(i.quantidade * i.custoUnitario)}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <p>
                      Qtd.: {NOME_ESTATISTICA[i.estatisticaQuantidade].toLowerCase()} · custo:{" "}
                      {NOME_ESTATISTICA[i.estatisticaCusto].toLowerCase()} · n = {i.n}
                      {i.ajustado ? <strong className="text-warning"> · ajustado pelo orçamentista</strong> : null}
                    </p>
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {i.origens.map((f) => (
                        <li key={`${f.arquivo}-${f.linha}`}>
                          <Fonte {...f} />
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border bg-surface-muted">
                <td colSpan={3} className="h-10 px-3 font-semibold">
                  Total{comCusto.length < o.itens.length ? ` (${o.itens.length - comCusto.length} itens sem custo identificado)` : ""}
                </td>
                <td className="h-10 px-3 text-right font-mono font-semibold tabular-nums">{formatarMoeda(total)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </>
  );
}
