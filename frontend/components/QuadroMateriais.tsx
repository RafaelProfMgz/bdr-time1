"use client";

import { Fragment, useState } from "react";
import { AvisoHistorico, card, Fonte, NaoIdentificado, Valor } from "@/components/ui";
import { casasDaUnidade, formatarMoeda } from "@/lib/formato";
import type { Material, ResumoEstatistico } from "@/lib/tipos";

function Moeda({ valor }: { valor: number | null | undefined }) {
  if (valor === null || valor === undefined) return <NaoIdentificado />;
  return <span className="tabular-nums">{formatarMoeda(valor)}</span>;
}

function Moda({ r, unidade, casas }: { r: ResumoEstatistico; unidade?: string; casas: number }) {
  if (r.moda === null) return <span className="text-xs text-muted">sem moda</span>;
  return <Valor valor={r.moda} unidade={unidade} casas={casas} />;
}

/** Histórico de materiais dos semelhantes (M11) com estatísticas (M12). */
export function QuadroMateriais({ materiais, comAviso = true }: { materiais: Material[]; comAviso?: boolean }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const [todosNoCelular, setTodosNoCelular] = useState(false);
  const VISIVEIS_NO_CELULAR = 6;

  if (materiais.length === 0) {
    return (
      <div className={`${card} p-4`}>
        <p className="font-semibold">Nenhum material para mostrar</p>
        <p className="mt-1 text-muted">Selecione uma obra com materiais disponíveis na aba Ranking.</p>
      </div>
    );
  }

  return (
    <div className="@container flex flex-col gap-3">
      {comAviso ? <AvisoHistorico /> : null}

      {/* Em espaços estreitos, cada material tem um cartão com dados e fontes por obra. */}
      <ul className="flex flex-col gap-2 @3xl:hidden">
        {(todosNoCelular ? materiais : materiais.slice(0, VISIVEIS_NO_CELULAR)).map((m) => {
          const casas = casasDaUnidade(m.unidade);
          const expandido = aberto === m.chave;
          const idDetalhe = `detalhe-${m.chave.replace(/[^a-z0-9]/gi, "")}`;
          return (
            <li key={m.chave} className={`${card} overflow-hidden`}>
              <button
                type="button"
                aria-expanded={expandido}
                aria-controls={idDetalhe}
                onClick={() => setAberto(expandido ? null : m.chave)}
                className="flex min-h-11 w-full items-start justify-between gap-3 p-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-primary">{m.descricao}</span>
                  <span className="block text-xs text-muted">
                    {m.unidade} · {m.quantidade.n} {m.quantidade.n === 1 ? "obra" : "obras"}
                    {m.quantidade.n === 1 ? <span className="text-warning"> · sem base estatística</span> : null}
                  </span>
                </span>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`mt-0.5 size-5 shrink-0 text-muted transition-transform duration-200 ease-out ${expandido ? "rotate-180" : ""}`}>
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-border px-3 py-2 text-sm">
                <dt className="text-muted">Qtd. mediana</dt>
                <dd className="text-right"><Valor valor={m.quantidade.mediana} unidade={m.unidade} casas={casas} /></dd>
                <dt className="text-muted">Média · moda</dt>
                <dd className="text-right">
                  <Valor valor={m.quantidade.media} casas={casas} /> · <Moda r={m.quantidade} casas={casas} />
                </dd>
                <dt className="text-muted">Taxa/m²</dt>
                <dd className="text-right">
                  {m.taxaM2 ? <Valor valor={m.taxaM2.mediana} unidade={`${m.unidade}/m²`} casas={casas === 0 ? 2 : 3} /> : <NaoIdentificado />}
                </dd>
                <dt className="text-muted">Custo (mediana)</dt>
                <dd className="text-right">{m.custo ? <Moeda valor={m.custo.mediana} /> : <NaoIdentificado />}</dd>
                {m.custo ? (
                  <>
                    <dt className="text-muted">Custo (moda)</dt>
                    <dd className="text-right">{m.custo.moda === null ? "sem moda" : <Moeda valor={m.custo.moda} />}</dd>
                    <dt className="text-muted">Custo mín.–máx.</dt>
                    <dd className="text-right"><Moeda valor={m.custo.min} /> – <Moeda valor={m.custo.max} /></dd>
                  </>
                ) : null}
              </dl>
              {expandido ? (
                <ul id={idDetalhe} aria-label={`Uso de ${m.descricao} em cada obra`} className="divide-y divide-border border-t border-border bg-background">
                  {m.usos.map((u) => (
                    <li key={`${u.obraId}-${u.origem.linha}`} className="flex flex-col gap-1 px-3 py-2 text-sm">
                      <p className="font-medium">{u.obraNome}</p>
                      <p className="text-xs text-muted">
                        {u.descricaoOriginal} ({u.unidadeOriginal}{u.unidadeOriginal !== m.unidade ? ` → ${m.unidade}` : ""})
                      </p>
                      <p className="flex flex-wrap justify-between gap-x-3">
                        <Valor valor={u.quantidade} unidade={m.unidade} casas={casas} />
                        <Valor valor={u.taxaM2} unidade={`${m.unidade}/m²`} casas={3} />
                        <span>
                          <Moeda valor={u.custoUnitario} />
                          {u.custoUnitario !== null && u.ano !== null ? <span className="text-xs text-muted"> ({u.ano})</span> : null}
                        </span>
                      </p>
                      <Fonte {...u.origem} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>

      {!todosNoCelular && materiais.length > VISIVEIS_NO_CELULAR ? (
        <button
          type="button"
          onClick={() => setTodosNoCelular(true)}
          className="min-h-11 rounded-md border border-border-input bg-surface px-4 font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring @3xl:hidden"
        >
          Mostrar todos os {materiais.length} materiais
        </button>
      ) : null}

      <div className={`${card} hidden overflow-x-auto @3xl:block`}>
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
                        className="flex min-h-6 items-center gap-2 text-left font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
                    <td className="h-10 px-3 text-right tabular-nums">{m.quantidade.n}</td>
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
                                  {u.custoUnitario !== null && u.ano !== null ? (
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
