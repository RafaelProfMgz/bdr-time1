"use client";

import { Fragment, useState } from "react";
import { AvisoHistorico, card, Fonte, NaoIdentificado, Valor } from "@/components/ui";
import { casasDaUnidade, formatarMoeda } from "@/lib/formato";
import type { Material, ResumoEstatistico } from "@/lib/tipos";

function Moeda({ valor }: { valor: number | null | undefined }) {
  if (valor === null || valor === undefined) return <NaoIdentificado />;
  return <span className="font-mono tabular-nums">{formatarMoeda(valor)}</span>;
}

function Moda({ r, unidade, casas }: { r: ResumoEstatistico; unidade?: string; casas: number }) {
  if (r.moda === null) return <span className="text-xs text-muted">sem moda</span>;
  return <Valor valor={r.moda} unidade={unidade} casas={casas} />;
}

/** Histórico de materiais dos semelhantes (M11) com estatísticas (M12). */
export function QuadroMateriais({ materiais }: { materiais: Material[] }) {
  const [aberto, setAberto] = useState<string | null>(null);

  if (materiais.length === 0) {
    return (
      <div className={`${card} p-4`}>
        <p className="font-semibold">Nenhum material para mostrar</p>
        <p className="mt-1 text-muted">Marque pelo menos uma obra como referência na lista acima.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <AvisoHistorico />
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full min-w-[60rem] text-left">
          <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
            <tr>
              <th className="h-10 px-3 font-medium">Material</th>
              <th className="h-10 px-3 text-right font-medium">n</th>
              <th className="h-10 px-3 text-right font-medium">Qtd. média</th>
              <th className="h-10 px-3 text-right font-medium">Qtd. mediana</th>
              <th className="h-10 px-3 text-right font-medium">Qtd. moda</th>
              <th className="h-10 px-3 text-right font-medium">Taxa/m² (mediana)</th>
              <th className="h-10 px-3 text-right font-medium">Custo unit. (med. · moda)</th>
              <th className="h-10 px-3 text-right font-medium">Custo mín.–máx.</th>
            </tr>
          </thead>
          <tbody>
            {materiais.map((m) => {
              const casas = casasDaUnidade(m.unidade);
              const expandido = aberto === m.chave;
              return (
                <Fragment key={m.chave}>
                  <tr className="border-t border-border hover:bg-surface-muted">
                    <td className="h-10 px-3">
                      <button
                        type="button"
                        aria-expanded={expandido}
                        onClick={() => setAberto(expandido ? null : m.chave)}
                        className="flex items-center gap-2 text-left font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <span aria-hidden="true" className="w-3 font-mono">
                          {expandido ? "−" : "+"}
                        </span>
                        {m.descricao}
                        <span className="text-xs font-normal text-muted">({m.unidade})</span>
                      </button>
                      {m.quantidade.n === 1 ? (
                        <span className="ml-5 text-xs text-warning">n = 1: sem base estatística</span>
                      ) : null}
                    </td>
                    <td className="h-10 px-3 text-right font-mono tabular-nums">{m.quantidade.n}</td>
                    <td className="h-10 px-3 text-right">
                      <Valor valor={m.quantidade.media} unidade={m.unidade} casas={casas} />
                    </td>
                    <td className="h-10 px-3 text-right">
                      <Valor valor={m.quantidade.mediana} unidade={m.unidade} casas={casas} />
                    </td>
                    <td className="h-10 px-3 text-right">
                      <Moda r={m.quantidade} unidade={m.unidade} casas={casas} />
                    </td>
                    <td className="h-10 px-3 text-right">
                      {m.taxaM2 ? (
                        <Valor valor={m.taxaM2.mediana} unidade={`${m.unidade}/m²`} casas={casas === 0 ? 2 : 3} />
                      ) : (
                        <NaoIdentificado />
                      )}
                    </td>
                    <td className="h-10 px-3 text-right">
                      {m.custo ? (
                        <>
                          <Moeda valor={m.custo.mediana} />
                          <span className="text-muted"> · </span>
                          {m.custo.moda === null ? (
                            <span className="text-xs text-muted">sem moda</span>
                          ) : (
                            <Moeda valor={m.custo.moda} />
                          )}
                        </>
                      ) : (
                        <NaoIdentificado />
                      )}
                    </td>
                    <td className="h-10 px-3 text-right text-xs">
                      {m.custo ? (
                        <>
                          <Moeda valor={m.custo.min} /> – <Moeda valor={m.custo.max} />
                        </>
                      ) : (
                        <NaoIdentificado />
                      )}
                    </td>
                  </tr>
                  {expandido ? (
                    <tr className="border-t border-border bg-background">
                      <td colSpan={8} className="px-3 py-3">
                        <table className="w-full text-left">
                          <caption className="sr-only">Uso de {m.descricao} em cada obra</caption>
                          <thead className="text-xs text-muted">
                            <tr>
                              <th className="px-2 py-1 font-medium">Obra</th>
                              <th className="px-2 py-1 font-medium">Como está na planilha</th>
                              <th className="px-2 py-1 text-right font-medium">Quantidade</th>
                              <th className="px-2 py-1 text-right font-medium">Taxa/m²</th>
                              <th className="px-2 py-1 text-right font-medium">Custo unit.</th>
                              <th className="px-2 py-1 font-medium">Origem</th>
                            </tr>
                          </thead>
                          <tbody>
                            {m.usos.map((u) => (
                              <tr key={`${u.obraId}-${u.origem.linha}`} className="border-t border-border">
                                <td className="px-2 py-1.5">{u.obraNome}</td>
                                <td className="px-2 py-1.5 text-xs">
                                  {u.descricaoOriginal}{" "}
                                  <span className="text-muted">
                                    ({u.unidadeOriginal}
                                    {u.unidadeOriginal !== m.unidade ? ` → ${m.unidade}` : ""})
                                  </span>
                                </td>
                                <td className="px-2 py-1.5 text-right">
                                  <Valor valor={u.quantidade} unidade={m.unidade} casas={casas} />
                                </td>
                                <td className="px-2 py-1.5 text-right">
                                  <Valor valor={u.taxaM2} unidade={`${m.unidade}/m²`} casas={3} />
                                </td>
                                <td className="px-2 py-1.5 text-right">
                                  <Moeda valor={u.custoUnitario} />
                                  {u.custoUnitario !== null ? (
                                    <span className="text-xs text-muted"> ({u.ano})</span>
                                  ) : null}
                                </td>
                                <td className="px-2 py-1.5">
                                  <Fonte {...u.origem} />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">
        Custos sem correção monetária: o ano de cada custo aparece no detalhe do material. A moda usa
        quantidades com 2 casas e custos ao centavo.
      </p>
    </div>
  );
}
