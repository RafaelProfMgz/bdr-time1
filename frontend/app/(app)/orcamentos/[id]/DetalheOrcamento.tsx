"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Carregando } from "@/components/Carregando";
import { ErroComRetentativa } from "@/components/ErroComRetentativa";
import { Skeleton } from "@/components/shadcn/skeleton";
import { AvisoHistorico, botao, card, NaoIdentificado, Valor } from "@/components/ui";
import { rotuloStatus, useConsultaAcervo, type FichaDoOrcamento } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarData, formatarMoeda, formatarPct } from "@/lib/formato";

export function DetalheOrcamento() {
  const { id } = useParams<{ id: string }>();
  const empresa = empresaAtiva(useSessao());
  const consulta = useConsultaAcervo<FichaDoOrcamento>(empresa?.id, `/orcamentos/${encodeURIComponent(id)}`);

  if (!empresa) return <Link href="/projetar" className={botao.secundario}>Criar empresa</Link>;
  if (!consulta) return <CarregandoDetalheOrcamento />;
  if ("erro" in consulta) {
    return (
      <ErroComRetentativa
        titulo={consulta.ausente ? "Orçamento não encontrado" : "Erro ao consultar o orçamento"}
        mensagem={consulta.erro}
        aoTentarNovamente={consulta.recarregar}
      />
    );
  }

  const orcamento = consulta.dados;
  return (
    <>
      <title>{`${orcamento.titulo} | Traço`}</title>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href="/orcamentos"
            transitionTypes={["nav-back"]}
            className="no-print text-xs text-primary hover:underline"
          >
            Orçamentos
          </Link>
          <h1 className="text-3xl font-semibold tracking-tight">{orcamento.titulo}</h1>
          <p className="mt-1 text-muted">{orcamento.codigo} · {rotuloStatus(orcamento.status)} · {formatarData(orcamento.criado_em)}</p>
        </div>
        <button type="button" onClick={() => window.print()} className={`${botao.primario} no-print`}>
          Exportar PDF
        </button>
      </div>

      <section aria-labelledby="titulo-pedido" className={`${card} p-4`}>
        <h2 id="titulo-pedido" className="font-semibold">Pedido</h2>
        <p className="mt-1 max-w-prose whitespace-pre-wrap">{orcamento.pedido_texto ?? <NaoIdentificado />}</p>
        <h3 className="mt-4 font-semibold">Obras de referência</h3>
        {!orcamento.referencias.length ? <p className="text-muted">Nenhuma referência cadastrada.</p> : (
          <ul className="mt-1 flex flex-wrap gap-2">
            {orcamento.referencias.map((obra) => (
              <li key={obra.obra_id} className="rounded-full bg-surface-muted px-3 py-1 text-xs">
                <Link href={`/obras/${obra.obra_id}`} className="text-primary hover:underline">{obra.obra_nome}</Link>
                {obra.similaridade !== null ? ` · ${formatarPct(Number(obra.similaridade) * 100)}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="itens-orcamento" className="flex flex-col gap-3">
        <h2 id="itens-orcamento" className="text-xl font-semibold">Itens ({orcamento.itens.length})</h2>
        {!orcamento.itens.length ? <p className="text-muted">Nenhum item cadastrado.</p> : (
          <>
            <AvisoHistorico />
            <div className={`${card} overflow-x-auto`}>
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2">Descrição</th>
                    <th scope="col" className="px-3 py-2 text-right">Quantidade</th>
                    {orcamento.pode_ver_precos ? <th scope="col" className="px-3 py-2 text-right">Custo unitário</th> : null}
                    <th scope="col" className="px-3 py-2">Origem</th>
                  </tr>
                </thead>
                <tbody>
                  {orcamento.itens.map((item) => (
                    <tr key={item.id} className="border-t border-border">
                      <td className="px-3 py-2">{item.descricao}</td>
                      <td className="px-3 py-2 text-right">
                        <Valor valor={Number(item.quantidade)} unidade={item.unidade} casas={4} />
                      </td>
                      {orcamento.pode_ver_precos ? (
                        <td className="px-3 py-2 text-right tabular-nums">
                          {item.custo_unitario === null ? <NaoIdentificado /> : formatarMoeda(Number(item.custo_unitario))}
                        </td>
                      ) : null}
                      <td className="px-3 py-2">
                        {!item.origens.length ? <NaoIdentificado /> : (
                          <ul className="space-y-1">
                            {item.origens.map((origem) => (
                              <li key={origem.item_planilha_id} className="text-xs">
                                <Link href={`/obras/${origem.obra_id}`} className="text-primary hover:underline">{origem.obra_nome}</Link>
                                <span className="block font-mono">{origem.nome_arquivo}{origem.revisao ? ` · rev. ${origem.revisao}` : ""}</span>
                                <span className="text-muted">{origem.aba} · linha {origem.linha}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {orcamento.pode_ver_precos ? (
          <p className="text-right font-semibold">
            Total registrado {orcamento.total === null ? <NaoIdentificado /> : formatarMoeda(Number(orcamento.total))}
          </p>
        ) : null}
      </section>
    </>
  );
}

export function CarregandoDetalheOrcamento() {
  return (
    <Carregando rotulo="Carregando orçamento…" className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4">
        <div className="flex-1 space-y-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-9 w-80 max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="h-10 w-32" />
      </div>
      <section className={`${card} space-y-4 p-4`}>
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-5 w-40" />
        <div className="flex gap-2">
          <Skeleton className="h-7 w-32 rounded-full" />
          <Skeleton className="h-7 w-40 rounded-full" />
        </div>
      </section>
      <section className="space-y-3">
        <Skeleton className="h-6 w-28" />
        <div className={`${card} space-y-3 p-4`}>
          {Array.from({ length: 5 }, (_, indice) => (
            <Skeleton key={indice} className="h-10 w-full" />
          ))}
        </div>
      </section>
    </Carregando>
  );
}
