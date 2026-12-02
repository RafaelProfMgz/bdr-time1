"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Cabecalho, Carregando } from "@/components/historico/comum";
import { Alerta, botao, card } from "@/components/ui";
import { consultarAcervo } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarNumero } from "@/lib/formato";
import { ROTULO_CAMPO, type Painel } from "@/lib/painel";
import { rotas } from "@/lib/rotas";

function formatarDataCurta(iso: string) {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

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

function Progresso({ titulo, valor, detalhe }: { titulo: string; valor: string | null; detalhe: string }) {
  const n = valor === null ? null : Math.min(100, Math.max(0, Number(valor)));
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <strong className="font-semibold">{titulo}</strong>
        <span className="text-lg font-semibold">
          <Percentual valor={valor} />
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={titulo}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={n ?? undefined}
        aria-valuetext={n === null ? "sem dados" : `${formatarNumero(n, 1)}%`}
        className="h-2.5 overflow-hidden rounded-full bg-surface-muted"
      >
        <i className="painel-barra block h-full rounded-full bg-primary" style={{ width: `${n ?? 0}%` }} />
      </div>
      <p className="text-sm text-muted">{detalhe}</p>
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
          <section aria-labelledby="titulo-baseline" className="quadriculado-noite rounded-2xl p-6 sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
              <h2 id="titulo-baseline" className="text-2xl text-noite-foreground">
                Antes × depois do TRAÇO
              </h2>
              <p className="text-sm text-noite-muted">
                {dados.baseline.medido_em ? `Mesma tarefa, sem e com o TRAÇO. Medido em ${formatarDataCurta(dados.baseline.medido_em)}.` : "Ainda não medido."}
              </p>
            </div>
            <dl className="mt-8 grid gap-px overflow-hidden rounded-xl bg-noite-border sm:grid-cols-3">
              {dados.baseline.metricas.map((m) => {
                const antes = m.antes === null ? null : Number(m.antes);
                const depois = m.depois === null ? null : Number(m.depois);
                const queda = antes && depois !== null ? Math.round((1 - depois / antes) * 100) : null;
                return (
                  <div key={m.chave} className="flex flex-col gap-3 bg-noite p-5">
                    <dt className="text-sm text-noite-muted">{m.nome}</dt>
                    <dd className="flex flex-col gap-2">
                      <span className="flex items-baseline gap-2">
                        {depois === null ? (
                          <span className="text-noite-muted italic">não medido</span>
                        ) : (
                          <>
                            <span className="numero-kpi text-noite-foreground">{formatarNumero(depois, Number.isInteger(depois) ? 0 : 1)}</span>
                            <span className="text-noite-muted">{m.unidade}</span>
                          </>
                        )}
                      </span>
                      <span className="text-sm text-noite-muted">
                        antes:{" "}
                        {antes === null ? "não medido" : <span className="tabular-nums line-through decoration-noite-muted/60">{formatarNumero(antes, Number.isInteger(antes) ? 0 : 1)} {m.unidade}</span>}
                        {queda !== null && queda > 0 ? <span className="ml-2 rounded-full border border-noite-border px-2 py-0.5 text-xs font-semibold text-noite-foreground tabular-nums">−{queda}%</span> : null}
                      </span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>

          <section aria-labelledby="titulo-conferido" className="flex flex-col gap-5">
            <h2 id="titulo-conferido" className="max-w-[30ch] text-[clamp(1.25rem,2.2vw,1.75rem)] leading-tight font-bold">
              {dados.revisao.percentual === null
                ? "Ainda não há linhas para conferir."
                : `${formatarNumero(Number(dados.revisao.percentual), 0)}% do acervo já foi conferido. ${dados.revisao.pendentes === 0 ? "Nenhuma linha pendente." : dados.revisao.pendentes === 1 ? "Falta 1 linha." : `Faltam ${inteiro(dados.revisao.pendentes)} linhas.`}`}
            </h2>
            <p className="max-w-[60ch] text-sm text-muted">Linha conferida é a que alguém aprovou. Só ela entra nos orçamentos como referência.</p>
            <div className={`${card} grid max-w-3xl gap-6 p-5 sm:p-6`}>
              <Progresso
                titulo="Linhas conferidas"
                valor={dados.revisao.percentual}
                detalhe={`${inteiro(dados.revisao.revisados)} revisadas, ${inteiro(dados.revisao.pendentes)} pendentes e ${inteiro(dados.revisao.rejeitados)} rejeitadas`}
              />
              <Progresso
                titulo="Unidades conhecidas"
                valor={dados.unidades.percentual}
                detalhe={`${inteiro(dados.unidades.conhecidas)} de ${inteiro(dados.unidades.total)} itens`}
              />
              <Progresso
                titulo="Registros com link para a fonte"
                valor={dados.fonte.percentual}
                detalhe={`${inteiro(dados.fonte.com_fonte)} de ${inteiro(dados.fonte.total)} com documento e aba, linha ou página`}
              />
            </div>
            {dados.revisao.pendentes > 0 ? (
              <Link href={rotas.revisao()} className={`${botao.primario} self-start`}>
                Conferir as próximas linhas
              </Link>
            ) : null}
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
