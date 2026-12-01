"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArmazensDaObra, PlanilhaOrcamento, PropostasDaObra } from "@/components/historico/AbasDaObra";
import { Arquivos } from "@/components/historico/Arquivos";
import {
  AvisoPendentes,
  Carregando,
  Moeda,
  Numero,
  OrigemValor,
  SeloRevisao,
  casasPara,
} from "@/components/historico/comum";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shadcn/tabs";
import { Alerta, botao, campo, card, Texto } from "@/components/ui";
import { useConsultaAcervo } from "@/lib/acervo";
import { consultarAcervo } from "@/lib/api";
import { formatarNumero } from "@/lib/formato";
import { ROTULO_FONTE, type ContagensObra, type HistoricoObra, type Indicador, type PaginaQuantitativos } from "@/lib/historico";
import { TabelaRolavel } from "@/components/TabelaRolavel";

const POR_PAGINA = 50;

type Aba = {
  valor: string;
  rotulo: string;
  quantidade: number | null;
  conteudo: ReactNode;
};

/**
 * Ficha da obra em abas, uma por planilha de origem (só aparecem as que têm dado vinculado):
 * propostas, indicadores históricos, custos por centro de custo, armazéns, quantitativos do COP,
 * planilha orçamentária (Orçamento, MC TOTAL, Custo Sienge) e arquivos.
 */
export function HistoricoDaObra({ empresa, obraId }: { empresa: string; obraId: number }) {
  const consulta = useConsultaAcervo<HistoricoObra>(empresa, `/obras/${obraId}/historico`);
  const [aba, setAba] = useState<string | null>(null);

  if (!consulta) return <Carregando rotulo="Carregando dados das planilhas…" />;
  if ("erro" in consulta) {
    return (
      <Alerta tom="danger" titulo="Dados das planilhas indisponíveis">
        {consulta.erro}
      </Alerta>
    );
  }
  // API anterior (sem contagens/armazéns): mostra o que vier, sem quebrar a ficha.
  const h = { ...consulta.dados, armazens: consulta.dados.armazens ?? [] };
  const c: ContagensObra = h.contagens ?? {
    propostas: 0,
    indicadores: h.indicadores.length,
    custos: h.custos.length,
    armazens: h.armazens.length,
    quantitativos: 1, // a aba consulta e some sozinha se não houver
    orcamento: 0,
    mc_total: 0,
    custo_sienge: 0,
  };
  const abas: Aba[] = [
    { valor: "propostas", rotulo: "Propostas", quantidade: c.propostas,
      conteudo: <PropostasDaObra empresa={empresa} obraId={obraId} /> },
    { valor: "orcamento", rotulo: "Orçamento", quantidade: c.orcamento,
      conteudo: <PlanilhaOrcamento empresa={empresa} obraId={obraId} fonte="orcamento" /> },
    { valor: "mc_total", rotulo: "MC Total", quantidade: c.mc_total,
      conteudo: <PlanilhaOrcamento empresa={empresa} obraId={obraId} fonte="mc_total" /> },
    { valor: "custo_sienge", rotulo: "Custo Sienge", quantidade: c.custo_sienge,
      conteudo: <PlanilhaOrcamento empresa={empresa} obraId={obraId} fonte="custo_sienge" /> },
    { valor: "quantitativos", rotulo: "Quantitativos (COP)", quantidade: c.quantitativos,
      conteudo: <Quantitativos empresa={empresa} obraId={obraId} /> },
    { valor: "indicadores", rotulo: "Histórico", quantidade: c.indicadores,
      conteudo: <Indicadores indicadores={h.indicadores} /> },
    { valor: "custos", rotulo: "Custos por CC", quantidade: h.pode_ver_precos ? c.custos : 0,
      conteudo: <Custos historico={h} /> },
    { valor: "armazens", rotulo: "Armazéns", quantidade: c.armazens,
      conteudo: <ArmazensDaObra armazens={h.armazens} /> },
    { valor: "arquivos", rotulo: "Arquivos", quantidade: null,
      conteudo: <Arquivos empresa={empresa} entidade="obra" entidadeId={String(obraId)} titulo="Arquivos da obra" /> },
  ].filter((a) => a.quantidade === null || a.quantidade > 0);  // fmt: skip
  const ativa = aba && abas.some((a) => a.valor === aba) ? aba : abas[0].valor;

  return (
    <section aria-labelledby="titulo-planilhas" className="no-print flex flex-col gap-3">
      <div>
        <h2 id="titulo-planilhas" className="text-xl font-semibold">Dados das planilhas</h2>
        <p className="text-sm text-muted">
          Uma aba por planilha de origem, como na planilha, com a linha de cada valor. Só aparecem as planilhas com
          dado desta obra.
        </p>
      </div>
      <Tabs value={ativa} onValueChange={setAba}>
        <TabsList className="h-auto flex-wrap justify-start">
          {abas.map((a) => (
            <TabsTrigger key={a.valor} value={a.valor} className="flex-none">
              {a.rotulo}
              {a.quantidade !== null ? (
                <span className="ml-1 text-xs text-muted tabular-nums">{formatarNumero(a.quantidade, 0)}</span>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
        {abas.map((a) => (
          <TabsContent key={a.valor} value={a.valor} className="pt-3">
            {a.conteudo}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}

function Indicadores({ indicadores }: { indicadores: Indicador[] }) {
  const porFonte = useMemo(() => {
    const mapa = new Map<string, Indicador[]>();
    for (const i of indicadores) mapa.set(i.fonte, [...(mapa.get(i.fonte) ?? []), i]);
    return [...mapa.entries()];
  }, [indicadores]);
  if (!indicadores.length) return null;
  return (
    <section aria-labelledby="titulo-indicadores" className="flex flex-col gap-3">
      <h2 id="titulo-indicadores" className="text-lg font-semibold">
        Indicadores históricos
      </h2>
      <AvisoPendentes quantidade={indicadores.filter((i) => i.status === "pendente").length} />
      <div className="grid gap-3 lg:grid-cols-2">
        {porFonte.map(([fonte, lista]) => (
          <details key={fonte} className={`${card} group overflow-hidden`} open={porFonte.length <= 2}>
            <summary className="flex cursor-pointer items-center justify-between gap-2 bg-surface-muted px-3 py-2 text-sm font-semibold">
              {ROTULO_FONTE[fonte] ?? fonte}
              <span className="text-xs font-normal text-muted">{lista.length} valores</span>
            </summary>
            <p className="px-3 pt-2">
              <OrigemValor origem={{ ...lista[0].origem, coluna: null }} />
            </p>
            <dl className="divide-y divide-border">
              {lista.map((i) => (
                <div key={`${i.origem.linha}-${i.origem.coluna}`} className="flex items-baseline justify-between gap-3 px-3 py-1.5 text-sm">
                  <dt className="text-muted" title={`Coluna ${i.origem.coluna} da planilha`}>
                    {i.indicador}
                  </dt>
                  <dd className="text-right font-medium">
                    {i.valor !== null ? <Numero valor={i.valor} casas={casasPara(i.valor)} /> : <Texto valor={i.valor_texto} />}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
    </section>
  );
}

function Custos({ historico }: { historico: HistoricoObra }) {
  const { custos } = historico;
  if (!custos.length) return null;
  const soma = (c: "orcado" | "realizado" | "comprometido") =>
    custos.some((x) => x[c] !== null) ? custos.reduce((t, x) => t + (x[c] === null ? 0 : Number(x[c])), 0) : null;
  const totais = { orcado: soma("orcado"), realizado: soma("realizado"), comprometido: soma("comprometido") };
  return (
    <section aria-labelledby="titulo-custos" className="flex flex-col gap-3">
      <h2 id="titulo-custos" className="text-lg font-semibold">
        Custos por centro de custo
      </h2>
      <TabelaRolavel rotulo="Orçado, realizado e comprometido por centro de custo">
        <table className="w-full min-w-[48rem] text-left text-sm">
          <caption className="sr-only">Orçado, realizado e comprometido por centro de custo</caption>
          <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
            <tr>
              <th scope="col" className="h-10 px-3 font-medium">Família</th>
              <th scope="col" className="h-10 px-3 font-medium">Centro de custo</th>
              <th scope="col" className="h-10 px-3 text-right font-medium">Orçado</th>
              <th scope="col" className="h-10 px-3 text-right font-medium">Realizado</th>
              <th scope="col" className="h-10 px-3 text-right font-medium">Comprometido</th>
              <th scope="col" className="h-10 px-3 font-medium">Revisão</th>
            </tr>
          </thead>
          <tbody>
            {custos.map((c) => (
              <tr key={c.origem.linha} className="border-t border-border">
                <td className="px-3 py-1.5 text-muted"><Texto valor={c.familia} /></td>
                <td className="px-3 py-1.5">
                  {c.centro_custo_codigo ? <span className="font-mono text-xs">{c.centro_custo_codigo} </span> : null}
                  <Texto valor={c.centro_custo_descricao} />
                </td>
                <td className="px-3 py-1.5 text-right"><Moeda valor={c.orcado} /></td>
                <td className="px-3 py-1.5 text-right"><Moeda valor={c.realizado} /></td>
                <td className="px-3 py-1.5 text-right"><Moeda valor={c.comprometido} /></td>
                <td className="px-3 py-1.5"><SeloRevisao status={c.status} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-border font-semibold">
            <tr>
              <th scope="row" colSpan={2} className="px-3 py-2 text-left">
                Total ({custos.length} linhas)
              </th>
              {(["orcado", "realizado", "comprometido"] as const).map((k) => (
                <td key={k} className="px-3 py-2 text-right">
                  <Moeda valor={totais[k] === null ? null : String(totais[k])} />
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </TabelaRolavel>
      <p className="text-xs text-muted">
        <OrigemValor origem={{ ...custos[0].origem, linha: custos[0].origem.linha, coluna: null }} /> e linhas seguintes.
        Total soma só as linhas com valor; linhas sem valor ficam como não identificado.
      </p>
    </section>
  );
}

function Quantitativos({ empresa, obraId }: { empresa: string; obraId: number }) {
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [pagina, setPagina] = useState(0);
  const [dados, setDados] = useState<PaginaQuantitativos | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const abortar = new AbortController();
    const parametros = new URLSearchParams({ limite: String(POR_PAGINA), deslocamento: String(pagina * POR_PAGINA) });
    if (termo) parametros.set("busca", termo);
    consultarAcervo<PaginaQuantitativos>(empresa, `/obras/${obraId}/quantitativos?${parametros}`, abortar.signal)
      .then((d) => {
        if (!abortar.signal.aborted) {
          setDados(d);
          setErro(null);
        }
      })
      .catch((e: unknown) => {
        if (!abortar.signal.aborted) setErro(e instanceof Error ? e.message : "Quantitativos indisponíveis.");
      });
    return () => abortar.abort();
  }, [empresa, obraId, termo, pagina]);

  if (dados && dados.total === 0 && !termo) return null;
  const paginas = dados ? Math.ceil(dados.total / POR_PAGINA) : 0;

  return (
    <section aria-labelledby="titulo-quantitativos" className="flex flex-col gap-3">
      <h2 id="titulo-quantitativos" className="text-lg font-semibold">
        Quantitativos orçado × projeto
        {dados ? <span className="ml-2 text-sm font-normal text-muted">{dados.total} serviços</span> : null}
      </h2>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setPagina(0);
          setTermo(busca.trim());
        }}
      >
        <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm font-medium">
          Buscar serviço ou código GC
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} className={`${campo} h-10 font-normal`} />
        </label>
        <button type="submit" className={botao.secundario}>
          Buscar
        </button>
      </form>
      {erro ? (
        <Alerta tom="danger" titulo="Quantitativos indisponíveis">
          {erro}
        </Alerta>
      ) : !dados ? (
        <Carregando rotulo="Carregando quantitativos…" />
      ) : (
        <>
          <TabelaRolavel rotulo="Quantitativos orçados e de projeto por serviço">
            <table className="w-full min-w-[60rem] text-left text-sm">
              <caption className="sr-only">Quantitativos orçados e de projeto por serviço</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-10 px-3 font-medium">Item</th>
                  <th scope="col" className="h-10 px-3 font-medium">Serviço</th>
                  <th scope="col" className="h-10 px-3 font-medium">GC</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Qtd orçada</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Qtd projeto</th>
                  {dados.pode_ver_precos ? (
                    <>
                      <th scope="col" className="h-10 px-3 text-right font-medium">R$ orçado</th>
                      <th scope="col" className="h-10 px-3 text-right font-medium">R$ projeto</th>
                    </>
                  ) : null}
                  <th scope="col" className="h-10 px-3 font-medium">Origem</th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.map((q) => (
                  <tr key={q.id} className="border-t border-border align-top">
                    <td className="px-3 py-1.5 font-mono text-xs">{q.item ?? ""}</td>
                    <td className="px-3 py-1.5">
                      <span className={q.quantidade_orcada !== null ? "" : "font-semibold"}>{q.descricao}</span>
                      {q.unidade_construtiva ? <span className="block text-xs text-muted">{[q.unidade_construtiva, q.etapa, q.subetapa].filter(Boolean).join(" › ")}</span> : null}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-xs">{q.codigo_gc ?? ""}</td>
                    <td className="px-3 py-1.5 text-right">
                      {q.quantidade_orcada !== null ? <Numero valor={q.quantidade_orcada} casas={casasPara(q.quantidade_orcada)} unidade={q.unidade ?? undefined} /> : null}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {q.quantidade_orcada !== null ? <Numero valor={q.quantidade_projeto} casas={casasPara(q.quantidade_projeto)} unidade={q.unidade ?? undefined} /> : null}
                    </td>
                    {dados.pode_ver_precos ? (
                      <>
                        <td className="px-3 py-1.5 text-right">{q.valor_orcado !== null ? <Moeda valor={q.valor_orcado} /> : null}</td>
                        <td className="px-3 py-1.5 text-right">{q.valor_projeto !== null ? <Moeda valor={q.valor_projeto} /> : null}</td>
                      </>
                    ) : null}
                    <td className="px-3 py-1.5 text-xs text-muted whitespace-nowrap">linha {q.origem.linha}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaRolavel>
          {dados.itens[0] ? (
            <p className="text-xs text-muted">
              Origem: <span className="font-mono">{dados.itens[0].origem.nome_arquivo}</span> · aba {dados.itens[0].origem.aba}.
              Linhas de título (etapas, sem quantidade) aparecem em negrito; nos serviços, valor ausente aparece como não identificado.
            </p>
          ) : null}
          {paginas > 1 ? (
            <nav aria-label="Páginas dos quantitativos" className="flex items-center gap-2">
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
    </section>
  );
}
