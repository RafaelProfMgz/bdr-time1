"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { Arquivos } from "@/components/historico/Arquivos";
import { Carregando, Numero, OrigemValor, SeloRevisao, casasPara } from "@/components/historico/comum";
import { Alerta, AvisoHistorico, card, NaoIdentificado, Texto } from "@/components/ui";
import { useConsultaAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import type { ArmazemDetalhe, Parametro } from "@/lib/historico";

/** Ficha do armazém: identificação, medidas e todos os parâmetros da planilha, por grupo. */
export function FichaArmazem() {
  const { id } = useParams<{ id: string }>();
  const empresa = empresaAtiva(useSessao());
  const consulta = useConsultaAcervo<ArmazemDetalhe>(empresa?.id, `/armazens/${encodeURIComponent(id)}`);

  const grupos = useMemo(() => {
    if (!consulta || !("dados" in consulta)) return [];
    const mapa = new Map<string, Parametro[]>();
    for (const p of consulta.dados.parametros) {
      const g = p.grupo ?? "Outros";
      mapa.set(g, [...(mapa.get(g) ?? []), p]);
    }
    return [...mapa.entries()];
  }, [consulta]);

  if (!empresa) return null;
  if (!consulta) return <Carregando rotulo="Carregando armazém…" />;
  if ("erro" in consulta) {
    return (
      <Alerta tom="danger" titulo={consulta.ausente ? "Armazém não encontrado" : "Erro ao consultar o armazém"}>
        <p>{consulta.erro}</p>
        <Link href="/armazens" className="font-medium underline">
          Voltar aos armazéns
        </Link>
      </Alerta>
    );
  }

  const a = consulta.dados;
  const medidas: [string, React.ReactNode][] = [
    ["Ano", a.ano ?? <NaoIdentificado />],
    ["Tipo", <Texto key="t" valor={a.tipo} />],
    ["Produto", <Texto key="p" valor={a.produto} />],
    ["Projeto", <Texto key="pj" valor={a.projeto} />],
    ["Parede", <Texto key="pa" valor={a.parede} />],
    ["Vão", <Numero key="v" valor={a.vao} casas={casasPara(a.vao)} />],
    ["Comp", <Numero key="c" valor={a.comprimento} casas={casasPara(a.comprimento)} />],
    ["Área", <Numero key="a" valor={a.area} casas={casasPara(a.area)} />],
    ["Capacidade", <Numero key="cap" valor={a.capacidade} casas={0} />],
    ["Tipo de estaca", <Texto key="e" valor={a.tipo_estaca} />],
    ["Peso aço total", <Numero key="pat" valor={a.peso_aco_total} casas={0} />],
    ["Tx aço AZ / m²", <Numero key="tx" valor={a.taxa_aco_m2} casas={2} />],
  ];

  return (
    <>
      <title>{`${a.obra_referencia} | Armazéns | TRAÇO`}</title>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/armazens" className="text-xs text-primary hover:underline">
            Armazéns graneleiros
          </Link>
          <h1 className="text-3xl font-semibold tracking-tight">{a.obra_referencia}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-muted">
            {a.obra_id ? (
              <Link href={`/obras/${a.obra_id}`} className="text-primary hover:underline">
                Obra: {a.obra_nome}
              </Link>
            ) : (
              <span>Obra sem número na planilha: não vinculada</span>
            )}
            <SeloRevisao status={a.status} />
          </p>
          <p className="mt-1">
            <OrigemValor origem={a.origem} />
          </p>
        </div>
      </div>
      <AvisoHistorico />

      <section aria-labelledby="titulo-medidas" className={`${card} p-4`}>
        <h2 id="titulo-medidas" className="mb-3 text-lg font-semibold">
          Identificação e medidas
        </h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
          {medidas.map(([rotulo, valor]) => (
            <div key={rotulo} className="flex flex-col">
              <dt className="text-xs text-muted">{rotulo}</dt>
              <dd className="font-medium">{valor}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-muted">Valores como estão na planilha, sem unidade presumida.</p>
      </section>

      <section aria-labelledby="titulo-parametros" className="flex flex-col gap-3">
        <h2 id="titulo-parametros" className="text-lg font-semibold">
          Parâmetros por grupo
          <span className="ml-2 text-sm font-normal text-muted">{a.parametros.length} valores</span>
        </h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {grupos.map(([grupo, parametros]) => (
            <section key={grupo} aria-label={grupo} className={`${card} overflow-hidden`}>
              <h3 className="border-b border-border bg-surface-muted px-3 py-2 text-xs font-semibold tracking-wide uppercase">
                {grupo}
              </h3>
              <dl className="divide-y divide-border">
                {parametros.map((p) => (
                  <div key={p.coluna} className="flex items-baseline justify-between gap-3 px-3 py-1.5 text-sm">
                    <dt className="text-muted" title={`Coluna ${p.coluna} da planilha`}>
                      {p.indicador}
                    </dt>
                    <dd className="text-right font-medium">
                      {p.valor !== null ? (
                        <Numero valor={p.valor} casas={casasPara(p.valor)} />
                      ) : (
                        <Texto valor={p.valor_texto} />
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <p className="text-xs text-muted">
          Cada valor vem da aba {a.origem.aba}, linha {a.origem.linha} de {a.origem.nome_arquivo}; passe o mouse no
          nome para ver a coluna. Células com &quot;-&quot; ou vazias não aparecem.
        </p>
      </section>

      <Arquivos empresa={empresa.id} entidade="armazem_graneleiro" entidadeId={String(a.id)} titulo="Arquivos do armazém" />
    </>
  );
}
