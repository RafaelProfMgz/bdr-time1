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
