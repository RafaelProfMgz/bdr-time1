"use client";

import { useEffect, useState } from "react";
import { Cabecalho, Carregando } from "@/components/historico/comum";
import { Alerta, card } from "@/components/ui";
import { consultarAcervo } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarNumero } from "@/lib/formato";
import { ROTULO_CAMPO, type Painel } from "@/lib/painel";

function SemBase({ texto }: { texto: string }) {
  return (
    <span className="inline-block rounded border border-dashed border-border-input px-1.5 text-xs text-muted italic">
      {texto}
    </span>
  );
}

function Percentual({ valor }: { valor: string | null }) {
  if (valor === null) return <SemBase texto="sem dados" />;
  return <span className="tabular-nums">{formatarNumero(Number(valor), 1)}%</span>;
}

function Medida({ valor, unidade }: { valor: string | null; unidade: string }) {
  if (valor === null) return <SemBase texto="não medido" />;
  return (
    <span className="whitespace-nowrap">
      <span className="tabular-nums">{formatarNumero(Number(valor), Number.isInteger(Number(valor)) ? 0 : 1)}</span>
      <span className="text-muted"> {unidade}</span>
    </span>
  );
}

function Kpi({ titulo, valor, detalhe }: { titulo: string; valor: string | null; detalhe: string }) {
  return (
    <div className={`${card} p-4`}>
      <p className="text-sm font-medium text-muted">{titulo}</p>
      <p className="mt-1 text-3xl font-semibold">
        <Percentual valor={valor} />
      </p>
      <p className="mt-1 text-sm text-muted">{detalhe}</p>
    </div>
  );
}

const inteiro = (n: number) => formatarNumero(n, 0);

/** Métricas do acervo medidas no banco e a comparação antes × depois da baseline (6.4). */
export function PainelMetricas({ incorporado = false }: { incorporado?: boolean } = {}) {
  const empresa = empresaAtiva(useSessao());
  const [dados, setDados] = useState<Painel | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!empresa) return;
    const abortar = new AbortController();
    consultarAcervo<Painel>(empresa.id, "/painel", abortar.signal)
      .then((d) => {
        if (!abortar.signal.aborted) {
          setDados(d);
          setErro(null);
        }
      })
      .catch((e: unknown) => {
        if (!abortar.signal.aborted) setErro(e instanceof Error ? e.message : "Painel indisponível.");
      });
    return () => abortar.abort();
  }, [empresa]);

  return (
    <>
      {incorporado ? (
        <p className="max-w-3xl text-muted">
          Qualidade do acervo medida no banco da empresa e a comparação antes × depois do Traço. Documentos superados não entram na conta.
        </p>
      ) : (
        <>
          <title>Painel de métricas | TRAÇO</title>
          <Cabecalho
            titulo="Painel de métricas"
            descricao="Qualidade do acervo medida no banco da empresa e a comparação antes × depois do Traço. Documentos superados não entram na conta."
          />
        </>
      )}

      {!empresa ? null : erro ? (
        <Alerta tom="danger" titulo="Painel indisponível">
          {erro}
        </Alerta>
      ) : !dados ? (
        <Carregando rotulo="Carregando o painel…" />
      ) : (
        <>
          <section aria-labelledby="titulo-baseline" tabIndex={0} className={`${card} overflow-x-auto p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}>
            <h2 id="titulo-baseline" className="text-lg font-semibold">
              Antes × depois
            </h2>
            <p className="mt-1 text-sm text-muted">
              Tarefa da baseline feita sem o Traço e repetida com ele.{" "}
              {dados.baseline.medido_em ? `Medido em ${dados.baseline.medido_em}.` : "Ainda não medido."}
            </p>
            <table className="mt-3 w-full min-w-[28rem] text-sm">
              <thead className="bg-surface-muted text-left">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Métrica
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Antes
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Depois
                  </th>
                </tr>
              </thead>
              <tbody>
                {dados.baseline.metricas.map((m) => (
                  <tr key={m.chave} className="border-t border-border">
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      {m.nome}
                    </th>
                    <td className="px-3 py-2 text-right">
                      <Medida valor={m.antes} unidade={m.unidade} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Medida valor={m.depois} unidade={m.unidade} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section aria-label="Qualidade do acervo" className="grid gap-3 sm:grid-cols-3">
            <Kpi
              titulo="Consistência de unidades"
              valor={dados.unidades.percentual}
              detalhe={`${inteiro(dados.unidades.conhecidas)} de ${inteiro(dados.unidades.total)} itens com unidade conhecida`}
            />
            <Kpi
              titulo="Acesso à fonte"
              valor={dados.fonte.percentual}
              detalhe={`${inteiro(dados.fonte.com_fonte)} de ${inteiro(dados.fonte.total)} registros com documento e aba/linha ou página`}
            />
            <Kpi
              titulo="Revisados"
              valor={dados.revisao.percentual}
              detalhe={`${inteiro(dados.revisao.revisados)} revisados, ${inteiro(dados.revisao.pendentes)} pendentes e ${inteiro(dados.revisao.rejeitados)} rejeitados`}
            />
          </section>

          <section aria-labelledby="titulo-cobertura" className={`${card} overflow-x-auto p-4`}>
            <h2 id="titulo-cobertura" className="text-lg font-semibold">
              Cobertura de campos
            </h2>
            <p className="mt-1 text-sm text-muted">
              Obras com cada campo preenchido, de {inteiro(dados.obras)} {dados.obras === 1 ? "obra" : "obras"}. Campos
              extraídos de documentos só contam depois de revisados.
            </p>
            <table className="mt-3 w-full min-w-[20rem] text-sm">
              <thead className="bg-surface-muted text-left">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Campo
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Obras
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Cobertura
                  </th>
                </tr>
              </thead>
              <tbody>
                {dados.cobertura_campos.map((c) => (
                  <tr key={c.campo} className="border-t border-border">
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      {ROTULO_CAMPO[c.campo]}
                    </th>
                    <td className="px-3 py-2 text-right tabular-nums">{inteiro(c.obras)}</td>
                    <td className="px-3 py-2 text-right">
                      <Percentual valor={c.percentual} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
