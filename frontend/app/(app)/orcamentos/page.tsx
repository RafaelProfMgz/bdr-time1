"use client";

import Link from "next/link";
import { Alerta, botao, card, NaoIdentificado, Texto, Valor } from "@/components/ui";
import { rotuloStatus, useConsultaAcervo, type ObraDoAcervo, type OrcamentosRecentes } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarData, formatarMoeda } from "@/lib/formato";

export default function Orcamentos() {
  const empresa = empresaAtiva(useSessao());
  const obras = useConsultaAcervo<ObraDoAcervo[]>(empresa?.id, "/obras");
  const orcamentos = useConsultaAcervo<OrcamentosRecentes>(empresa?.id, "/orcamentos");

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Orçamentos</h1>
          {empresa ? <p className="mt-1 text-muted">{empresa.nome}</p> : null}
        </div>
        <Link href="/projetar" className={botao.primario}>{empresa ? "Planejar" : "Criar empresa"}</Link>
      </div>

      {!empresa ? <p className="text-muted">Crie uma empresa para consultar o acervo.</p> : (
        <>
          <section aria-labelledby="titulo-orcamentos" className="flex flex-col gap-4">
            <h2 id="titulo-orcamentos" className="text-xl font-semibold">Últimos orçamentos</h2>
            {!orcamentos ? <p role="status" className="text-muted">Carregando orçamentos…</p>
              : "erro" in orcamentos ? <Alerta tom="danger" titulo="Orçamentos indisponíveis">{orcamentos.erro}</Alerta>
                : !orcamentos.dados.orcamentos.length ? <p className="text-muted">Nenhum orçamento cadastrado nesta empresa.</p>
                  : (
                    <div className={`${card} overflow-x-auto`}>
                      <table className="w-full text-left text-sm">
                        <thead className="bg-surface-muted">
                          <tr>
                            <th scope="col" className="px-3 py-2">Orçamento</th>
                            <th scope="col" className="px-3 py-2">Situação</th>
                            {orcamentos.dados.pode_ver_precos ? (
                              <th scope="col" className="px-3 py-2 text-right">Total</th>
                            ) : null}
                            <th scope="col" className="px-3 py-2">Criado em</th>
                          </tr>
                        </thead>
                        <tbody>
                          {orcamentos.dados.orcamentos.map((o) => (
                            <tr key={o.id} className="border-t border-border">
                              <td className="px-3 py-2">
                                <Link href={`/orcamentos/${o.id}`} className="font-medium text-primary hover:underline">
                                  {o.titulo}
                                </Link>
                                <p className="font-mono text-xs text-muted">{o.codigo}</p>
                              </td>
                              <td className="px-3 py-2">{rotuloStatus(o.status)}</td>
                              {orcamentos.dados.pode_ver_precos ? (
                                <td className="px-3 py-2 text-right font-mono tabular-nums">
                                  {o.total === null ? <NaoIdentificado /> : formatarMoeda(Number(o.total))}
                                </td>
                              ) : null}
                              <td className="whitespace-nowrap px-3 py-2 text-muted">{formatarData(o.criado_em)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
          </section>

          <section aria-labelledby="titulo-obras" className="flex flex-col gap-4">
            <h2 id="titulo-obras" className="text-xl font-semibold">Obras recentes no acervo</h2>
            {!obras ? <p role="status" className="text-muted">Carregando obras…</p>
              : "erro" in obras ? <Alerta tom="danger" titulo="Obras indisponíveis">{obras.erro}</Alerta>
                : !obras.dados.length ? <p className="text-muted">Nenhuma obra cadastrada nesta empresa.</p>
                  : (
                    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {obras.dados.map((obra) => (
                        <li key={obra.id} className={`${card} p-4`}>
                          <Link href={`/obras/${obra.id}`} className="text-base font-semibold text-primary hover:underline">
                            {obra.nome}
                          </Link>
                          <p className="mt-1 text-xs text-muted">{obra.tipologia} · {rotuloStatus(obra.status)}</p>
                          <dl className="mt-3 grid grid-cols-2 gap-2">
                            <dt className="text-muted">Área</dt>
                            <dd className="text-right">
                              <Valor valor={obra.area_m2 === null ? null : Number(obra.area_m2)} unidade="m²" />
                            </dd>
                            <dt className="text-muted">Ano</dt>
                            <dd className="text-right"><Texto valor={obra.ano?.toString() ?? null} /></dd>
                          </dl>
                        </li>
                      ))}
                    </ul>
                  )}
          </section>
        </>
      )}
    </>
  );
}
