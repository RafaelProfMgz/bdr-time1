"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Carregando, Moeda, Numero, OrigemValor, SeloRevisao, casasPara } from "@/components/historico/comum";
import { Alerta, botao, campo, card, NaoIdentificado, Texto } from "@/components/ui";
import { useConsultaAcervo } from "@/lib/acervo";
import { rotas } from "@/lib/rotas";
import { consultarAcervo } from "@/lib/api";
import { formatarData } from "@/lib/formato";
import type { ArmazemResumo, FonteOrcamento, PaginaOrcamento, PropostaDaObra } from "@/lib/historico";
import { TabelaRolavel } from "@/components/TabelaRolavel";

const POR_PAGINA = 100;

/** Propostas do Controle de Orçamentos vinculadas à obra (pelo Nº Sienge). */
export function PropostasDaObra({ empresa, obraId }: { empresa: string; obraId: number }) {
  const consulta = useConsultaAcervo<PropostaDaObra[]>(empresa, `/obras/${obraId}/propostas`);
  if (!consulta) return <Carregando rotulo="Carregando propostas…" />;
  if ("erro" in consulta) return <Alerta tom="danger" titulo="Propostas indisponíveis">{consulta.erro}</Alerta>;
  const lista = consulta.dados;
  const comValor = lista.some((p) => p.venda !== null || p.custo_direto !== null);
  return (
    <div className="flex flex-col gap-3">
      <TabelaRolavel rotulo="Propostas vinculadas à obra">
        <table className="w-full min-w-[72rem] text-left text-sm">
          <caption className="sr-only">Propostas vinculadas à obra</caption>
          <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
            <tr>
              <th scope="col" className="h-10 px-3 font-medium">Proposta</th>
              <th scope="col" className="h-10 px-3 font-medium">Situação</th>
              <th scope="col" className="h-10 px-3 font-medium">Categoria · Segmento · Tipo</th>
              <th scope="col" className="h-10 px-3 font-medium">Orçamentista</th>
              <th scope="col" className="h-10 px-3 text-right font-medium">Área (m²)</th>
              <th scope="col" className="h-10 px-3 text-right font-medium">Aço civil (kg)</th>
              <th scope="col" className="h-10 px-3 text-right font-medium">Aço CA-50/60 (kg)</th>
              <th scope="col" className="h-10 px-3 text-right font-medium">Concreto (m³)</th>
              <th scope="col" className="h-10 px-3 text-right font-medium">Pré-moldado (m³)</th>
              {comValor ? <th scope="col" className="h-10 px-3 text-right font-medium">Venda</th> : null}
              <th scope="col" className="h-10 px-3 font-medium">Entrega</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className="border-t border-border align-top">
                <td className="px-3 py-2">
                  <span className="font-medium">{p.codificacao ?? `${p.ano ?? ""}_${p.numero ?? ""}`}</span>
                  {p.revisao ? <span className="text-xs text-muted"> · {p.revisao}</span> : null}
                  <span className="block"><OrigemValor origem={p.origem} /></span>
                </td>
                <td className="px-3 py-2">
                  <Texto valor={p.status_orcamento} />
                  <span className="block"><SeloRevisao status={p.status} /></span>
                </td>
                <td className="px-3 py-2">
                  {[p.categoria, p.segmento, p.tipo].some(Boolean) ? [p.categoria, p.segmento, p.tipo].filter(Boolean).join(" · ") : <NaoIdentificado />}
                </td>
                <td className="px-3 py-2"><Texto valor={p.orcamentista} /></td>
                <td className="px-3 py-2 text-right"><Numero valor={p.area_m2} casas={casasPara(p.area_m2)} /></td>
                <td className="px-3 py-2 text-right"><Numero valor={p.aco_civil_kg} casas={0} /></td>
                <td className="px-3 py-2 text-right"><Numero valor={p.aco_ca_kg} casas={0} /></td>
                <td className="px-3 py-2 text-right"><Numero valor={p.concreto_m3} casas={2} /></td>
                <td className="px-3 py-2 text-right"><Numero valor={p.pre_moldado_m3} casas={2} /></td>
                {comValor ? <td className="px-3 py-2 text-right"><Moeda valor={p.venda} /></td> : null}
                <td className="px-3 py-2 whitespace-nowrap">{p.entrega ? formatarData(p.entrega) : <NaoIdentificado />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaRolavel>
      <p className="text-xs text-muted">
        Quantitativos da proposta como estão no Controle de Orçamentos (unidades declaradas na própria planilha).
      </p>
    </div>
  );
}

/** Armazéns graneleiros da obra, com as medidas principais e link para a ficha completa. */
export function ArmazensDaObra({ armazens }: { armazens: ArmazemResumo[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {armazens.map((a) => (
        <li key={a.id} className={`${card} p-4`}>
          <Link href={rotas.obras({ aba: "armazens", id: a.id })} scroll={false} className="inline-flex min-h-10 items-center font-semibold text-primary hover:underline">
            {a.obra_referencia}
          </Link>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
            {(
              [
                ["Tipo", <Texto key="t" valor={a.tipo} />],
                ["Produto", <Texto key="p" valor={a.produto} />],
                ["Estaca", <Texto key="e" valor={a.tipo_estaca} />],
                ["Vão", <Numero key="v" valor={a.vao} casas={casasPara(a.vao)} />],
                ["Comp", <Numero key="c" valor={a.comprimento} casas={casasPara(a.comprimento)} />],
                ["Área", <Numero key="a" valor={a.area} casas={casasPara(a.area)} />],
                ["Capacidade", <Numero key="cap" valor={a.capacidade} casas={0} />],
                ["Peso aço total", <Numero key="pa" valor={a.peso_aco_total} casas={0} />],
                ["Tx aço AZ/m²", <Numero key="tx" valor={a.taxa_aco_m2} casas={2} />],
              ] as const
            ).map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt className="text-xs text-muted">{rotulo}</dt>
                <dd className="font-medium">{valor}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 flex flex-wrap items-center gap-2">
            <SeloRevisao status={a.status} />
            <OrigemValor origem={a.origem} />
          </p>
        </li>
      ))}
    </ul>
  );
}

function profundidade(item: string | null): number {
  return item ? item.split(".").filter(Boolean).length : 0;
}

/**
 * Planilha orçamentária da obra como na aba de origem: hierarquia de itens, quantidade, composição
 * do preço e, à esquerda, o memorial de cálculo da mesma linha. Custos só com permissão de preço.
 */
export function PlanilhaOrcamento({
  empresa,
  obraId,
  fonte,
}: {
  empresa: string;
  obraId: number;
  fonte: FonteOrcamento;
}) {
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [pagina, setPagina] = useState(0);
  const [dados, setDados] = useState<PaginaOrcamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const abortar = new AbortController();
    const parametros = new URLSearchParams({
      fonte,
      limite: String(POR_PAGINA),
      deslocamento: String(pagina * POR_PAGINA),
    });
    if (termo) parametros.set("busca", termo);
    consultarAcervo<PaginaOrcamento>(empresa, `/obras/${obraId}/orcamento?${parametros}`, abortar.signal)
      .then((d) => {
        if (!abortar.signal.aborted) {
          setDados(d);
          setErro(null);
        }
      })
      .catch((e: unknown) => {
        if (!abortar.signal.aborted) setErro(e instanceof Error ? e.message : "Planilha indisponível.");
      });
    return () => abortar.abort();
  }, [empresa, obraId, fonte, termo, pagina]);

  const sienge = fonte === "custo_sienge";
  const paginas = dados ? Math.ceil(dados.total / POR_PAGINA) : 0;
  const precos = dados?.pode_ver_precos ?? false;

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPagina(0);
          setTermo(busca.trim());
        }}
      >
        <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm font-medium">
          Buscar descrição, item ou código GC
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} className={`${campo} h-10 font-normal`} />
        </label>
        <button type="submit" className={botao.secundario}>
          Buscar
        </button>
        {dados ? <span className="text-sm text-muted">{dados.total} linhas</span> : null}
      </form>
      {!precos && dados ? (
        <p className="text-sm text-muted">Custos e venda aparecem só para quem tem permissão de ver custos e preços.</p>
      ) : null}

      {erro ? (
        <Alerta tom="danger" titulo="Planilha indisponível">{erro}</Alerta>
      ) : !dados ? (
        <Carregando rotulo="Carregando planilha…" />
      ) : dados.total === 0 ? (
        <p className="text-sm text-muted">Nenhuma linha com esse filtro.</p>
      ) : (
        <>
          <TabelaRolavel rotulo="Planilha orçamentária da obra" rolagem="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[80rem] text-left text-sm">
              <caption className="sr-only">Planilha orçamentária da obra</caption>
              <thead className="sticky top-0 z-10 bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  {!sienge ? <th scope="col" className="h-10 px-3 font-medium">Memorial de cálculo</th> : null}
                  <th scope="col" className="h-10 px-3 font-medium">Item</th>
                  <th scope="col" className="h-10 px-3 font-medium">Descrição</th>
                  <th scope="col" className="h-10 px-3 font-medium">GC</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Qtde</th>
                  {precos ? (
                    sienge ? (
                      <>
                        <th scope="col" className="h-10 px-3 text-right font-medium">Preço unit.</th>
                        <th scope="col" className="h-10 px-3 text-right font-medium">Preço total</th>
                      </>
                    ) : (
                      <>
                        <th scope="col" className="h-10 px-3 text-right font-medium">Custo unit.</th>
                        <th scope="col" className="h-10 px-3 text-right font-medium">Material</th>
                        <th scope="col" className="h-10 px-3 text-right font-medium">MDO</th>
                        <th scope="col" className="h-10 px-3 text-right font-medium">Equipamento</th>
                        <th scope="col" className="h-10 px-3 text-right font-medium">Verbas</th>
                        <th scope="col" className="h-10 px-3 text-right font-medium">Venda total</th>
                      </>
                    )
                  ) : null}
                  <th scope="col" className="h-10 px-3 font-medium">Linha</th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.map((l) => {
                  const nivel = profundidade(l.item);
                  const titulo = nivel > 0 && nivel <= 3;
                  return (
                    <tr key={l.id} className={`border-t border-border align-top ${titulo ? "bg-surface-muted/50" : ""}`}>
                      {!sienge ? (
                        <td className="px-3 py-1.5 text-xs">
                          {l.memorial_parametro ? (
                            <>
                              <span className="text-muted">{l.memorial_parametro}</span>
                              {l.memorial_valor !== null ? (
                                <span className="ml-1 font-medium whitespace-nowrap">
                                  = <Numero valor={l.memorial_valor} casas={casasPara(l.memorial_valor)} unidade={l.memorial_unidade ?? undefined} />
                                </span>
                              ) : l.memorial_texto ? (
                                <span className="ml-1 font-medium">= {l.memorial_texto}</span>
                              ) : null}
                            </>
                          ) : null}
                        </td>
                      ) : null}
                      <td className="px-3 py-1.5 font-mono text-xs whitespace-nowrap">{l.item ?? ""}</td>
                      <td className="px-3 py-1.5" style={{ paddingLeft: `${0.75 + Math.max(0, nivel - 1) * 0.75}rem` }}>
                        <span className={titulo ? "font-semibold" : ""}>{l.descricao}</span>
                      </td>
                      <td className="px-3 py-1.5 font-mono text-xs">{l.codigo_gc ?? ""}</td>
                      <td className="px-3 py-1.5 text-right">
                        {l.quantidade !== null ? (
                          <Numero valor={l.quantidade} casas={casasPara(l.quantidade)} unidade={l.unidade ?? undefined} />
                        ) : titulo ? null : (
                          <NaoIdentificado />
                        )}
                      </td>
                      {precos ? (
                        sienge ? (
                          <>
                            <td className="px-3 py-1.5 text-right">{l.custo_unitario !== null ? <Moeda valor={l.custo_unitario} /> : null}</td>
                            <td className="px-3 py-1.5 text-right">{l.custo_total !== null ? <Moeda valor={l.custo_total} /> : null}</td>
                          </>
                        ) : (
                          <>
                            {(["custo_unitario", "material", "mao_de_obra", "equipamento", "verbas", "venda_total"] as const).map((c) => (
                              <td key={c} className="px-3 py-1.5 text-right">{l[c] !== null ? <Moeda valor={l[c]} /> : null}</td>
                            ))}
                          </>
                        )
                      ) : null}
                      <td className="px-3 py-1.5 text-xs text-muted whitespace-nowrap">{l.origem.linha}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaRolavel>
          {dados.itens[0] ? (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <OrigemValor origem={{ ...dados.itens[0].origem, coluna: null }} /> e linhas seguintes ·
              <SeloRevisao status={dados.itens[0].status} />
              Itens até o 3º nível aparecem em destaque. Célula vazia na planilha fica em branco; quantidade ausente num
              insumo aparece como não identificado.
            </p>
          ) : null}
          {paginas > 1 ? (
            <nav aria-label="Páginas da planilha" className="flex items-center gap-2">
              <button type="button" className={botao.pequeno} disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>
                Anterior
              </button>
              <span className="text-sm tabular-nums">
                Página {pagina + 1} de {paginas}
              </span>
              <button type="button" className={botao.pequeno} disabled={pagina + 1 >= paginas} onClick={() => setPagina((p) => p + 1)}>
                Próxima
              </button>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
