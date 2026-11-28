"use client";

import Link from "next/link";
import { botao, card, Texto, Valor } from "@/components/ui";
import { useOrcamentos } from "@/lib/armazenamento";
import { formatarData, formatarMoeda } from "@/lib/formato";
import { listarObras } from "@/lib/servico";
import type { Orcamento } from "@/lib/tipos";

function totalDoOrcamento(o: Orcamento): number | null {
  let total = 0;
  for (const i of o.itens) {
    if (i.custoUnitario === null) return null;
    total += i.quantidade * i.custoUnitario;
  }
  return total;
}

export default function OrcamentosSalvos() {
  const orcamentos = useOrcamentos();
  const obras = [...listarObras()].sort((a, b) => b.ano - a.ano).slice(0, 6);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Orçamentos salvos</h1>
          <p className="mt-1 text-muted">Últimos orçamentos e obras do acervo da empresa.</p>
        </div>
        <Link href="/projetar" className={botao.primario}>
          Planejar
        </Link>
      </div>

      <section aria-labelledby="titulo-orcamentos" className="flex flex-col gap-4">
        <h2 id="titulo-orcamentos" className="text-xl font-semibold">
          Últimos orçamentos
        </h2>
        {orcamentos === undefined ? (
          <p role="status" className="text-muted">
            Carregando…
          </p>
        ) : orcamentos.length === 0 ? (
          <div className={`${card} p-4`}>
            <p className="font-semibold">Nenhum orçamento salvo ainda</p>
            <p className="mt-1 text-muted">
              Clique em <strong>Planejar</strong>, descreva o pedido e monte o primeiro orçamento a partir
              das obras semelhantes.
            </p>
          </div>
        ) : (
          <div className={`${card} overflow-x-auto`}>
            <table className="w-full text-left">
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th className="h-10 px-3 font-medium">Orçamento</th>
                  <th className="h-10 px-3 font-medium">Autor</th>
                  <th className="h-10 px-3 text-right font-medium">Itens</th>
                  <th className="h-10 px-3 text-right font-medium">Total</th>
                  <th className="h-10 px-3 font-medium">Salvo em</th>
                </tr>
              </thead>
              <tbody>
                {orcamentos.slice(0, 10).map((o) => {
                  const total = totalDoOrcamento(o);
                  return (
                    <tr key={o.id} className="border-t border-border hover:bg-surface-muted">
                      <td className="h-10 px-3">
                        <Link
                          href={`/orcamentos/${o.id}`}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          {o.nome}
                        </Link>
                      </td>
                      <td className="h-10 px-3">{o.autor}</td>
                      <td className="h-10 px-3 text-right font-mono tabular-nums">{o.itens.length}</td>
                      <td className="h-10 px-3 text-right font-mono tabular-nums">
                        {total === null ? <span className="text-muted">custo incompleto</span> : formatarMoeda(total)}
                      </td>
                      <td className="h-10 px-3 text-muted">{formatarData(o.criadoEm)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="titulo-obras" className="flex flex-col gap-4">
        <h2 id="titulo-obras" className="text-xl font-semibold">
          Obras recentes no acervo
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {obras.map((o) => (
            <li key={o.id} className={`${card} p-4`}>
              <Link
                href={`/obras/${o.id}`}
                className="text-base font-semibold text-primary underline-offset-2 hover:underline"
              >
                {o.nome}
              </Link>
              <p className="mt-1 text-xs text-muted">
                {o.tipologia} · {o.ano}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1">
                <dt className="text-muted">Área</dt>
                <dd className="text-right">
                  <Valor valor={o.area} unidade="m²" />
                </dd>
                <dt className="text-muted">Capacidade</dt>
                <dd className="text-right">
                  <Valor valor={o.capacidade} unidade="t" casas={0} />
                </dd>
                <dt className="text-muted">Fundação</dt>
                <dd className="text-right">
                  <Texto valor={o.fundacao} />
                </dd>
              </dl>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
