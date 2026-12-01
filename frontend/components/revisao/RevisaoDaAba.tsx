"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Cabecalho, Carregando } from "@/components/historico/comum";
import { TabelaDeLinhas } from "@/components/revisao/comum";
import { Alerta, botao, campo, card } from "@/components/ui";
import { consultarAcervo } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { aprovarAba, caminhoDaAba, linhasAAprovar, type AprovacaoDaAba, type DetalheDaAba } from "@/lib/revisao";

const VOLTAR = (
  <Link href="/revisao" className={botao.secundario}>
    Voltar para a fila
  </Link>
);

/**
 * Aprovação em lote de uma aba: o revisor confere as linhas com alerta e uma amostra das demais e
 * aprova tudo de uma vez. Linhas com alerta só entram com justificativa.
 */
export function RevisaoDaAba() {
  const parametros = useSearchParams();
  const documento = Number(parametros.get("documento"));
  const aba = parametros.get("aba") ?? "";
  const valido = Number.isInteger(documento) && documento > 0 && aba !== "";
  const empresaId = empresaAtiva(useSessao())?.id;
  const chave = `${empresaId ?? ""}:${documento}:${aba}`;
  const [consulta, setConsulta] = useState<{ chave: string; detalhe?: DetalheDaAba; erro?: string } | null>(null);
  const [conferido, setConferido] = useState(false);
  const [incluirAlertas, setIncluirAlertas] = useState(false);
  const [justificativa, setJustificativa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [aprovada, setAprovada] = useState<AprovacaoDaAba | null>(null);

  useEffect(() => {
    if (!empresaId || !valido) return;
    const abortar = new AbortController();
    consultarAcervo<DetalheDaAba>(empresaId, caminhoDaAba(documento, aba), abortar.signal)
      .then((detalhe) => {
        if (!abortar.signal.aborted) setConsulta({ chave, detalhe });
      })
      .catch((e: unknown) => {
        if (!abortar.signal.aborted) setConsulta({ chave, erro: e instanceof Error ? e.message : "Aba indisponível." });
      });
    return () => abortar.abort();
  }, [empresaId, valido, documento, aba, chave]);

  if (!valido) {
    return (
      <div className={`${card} max-w-2xl p-4`}>
        <p className="font-semibold">Aba não informada</p>
        <p className="mt-1 text-muted">Escolha uma aba na fila de revisão.</p>
        <div className="mt-3">{VOLTAR}</div>
      </div>
    );
  }

  const atual = consulta?.chave === chave ? consulta : null;
  if (!empresaId || !atual) return <Carregando rotulo="Carregando a aba…" />;
  if (!atual.detalhe) {
    return (
      <div className="flex flex-col gap-3">
        <Alerta tom="danger" titulo="Aba indisponível">
          {atual.erro}
        </Alerta>
        <div>{VOLTAR}</div>
      </div>
    );
  }

  if (aprovada) {
    return (
      <div className={`${card} flex max-w-2xl flex-col gap-3 p-4`} role="status">
        <p className="font-semibold">
          {aprovada.aprovadas} {aprovada.aprovadas === 1 ? "linha aprovada" : "linhas aprovadas"} na aba {aprovada.aba}.
        </p>
        {aprovada.ignoradas_com_alerta ? (
          <p className="text-muted">
            {aprovada.ignoradas_com_alerta}{" "}
            {aprovada.ignoradas_com_alerta === 1 ? "linha com alerta continua pendente" : "linhas com alerta continuam pendentes"}.
            Elas só entram no Planejar depois de revisadas.
          </p>
        ) : null}
        <div>{VOLTAR}</div>
      </div>
    );
  }

  const { resumo, linhas_com_alerta: comAlerta, amostra } = atual.detalhe;
  const quantidade = linhasAAprovar(resumo, incluirAlertas);

  async function aprovar() {
    if (!empresaId) return;
    if (incluirAlertas && justificativa.trim().length < 5) {
      setErroAcao("Escreva uma justificativa com pelo menos 5 caracteres para aprovar as linhas com alerta.");
      return;
    }
    setEnviando(true);
    setErroAcao(null);
    try {
      setAprovada(await aprovarAba(empresaId, documento, aba, incluirAlertas, justificativa.trim()));
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : "Não foi possível aprovar a aba.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <title>{`Revisar ${resumo.aba} | TRAÇO`}</title>
      <Cabecalho
        titulo={`Aba ${resumo.aba}`}
        descricao={
          <>
            <span className="font-mono text-sm">{resumo.nome_arquivo}</span> · {resumo.pendentes}{" "}
            {resumo.pendentes === 1 ? "linha pendente" : "linhas pendentes"} de {resumo.total}
          </>
        }
        acoes={VOLTAR}
      />

      {resumo.pendentes === 0 ? (
        <p className={`${card} p-6 text-muted`}>Esta aba não tem linhas pendentes.</p>
      ) : (
        <>
          <section aria-labelledby="titulo-alertas" className={`${card} flex flex-col`}>
            <h2 id="titulo-alertas" className="px-4 pt-4 text-lg font-semibold">
              Linhas com alerta ({resumo.com_alerta})
            </h2>
            <p className="px-4 pb-3 text-sm text-muted">
              Unidade desconhecida, valor fora da faixa ou descrição vazia. Ficam de fora da aprovação, a menos que você as
              inclua com justificativa.
            </p>
            {comAlerta.length === 0 ? (
              <p className="px-4 pb-4 text-muted">Nenhuma linha pendente com alerta.</p>
            ) : (
              <>
                <TabelaDeLinhas titulo="Linhas pendentes com alerta" linhas={comAlerta} />
                {resumo.com_alerta > comAlerta.length ? (
                  <p className="px-4 py-3 text-sm text-muted">
                    Mostrando as primeiras {comAlerta.length} de {resumo.com_alerta} linhas com alerta.
                  </p>
                ) : null}
              </>
            )}
          </section>

          <section aria-labelledby="titulo-amostra" className={`${card} flex flex-col`}>
            <h2 id="titulo-amostra" className="px-4 pt-4 text-lg font-semibold">
              Amostra das demais linhas ({amostra.length})
            </h2>
            <p className="px-4 pb-3 text-sm text-muted">
              Linhas espaçadas ao longo da aba, para conferir contra a planilha de origem.
            </p>
            {amostra.length === 0 ? (
              <p className="px-4 pb-4 text-muted">Nenhuma linha pendente sem alerta.</p>
            ) : (
              <TabelaDeLinhas titulo="Amostra das linhas pendentes sem alerta" linhas={amostra} />
            )}
          </section>

          <section aria-labelledby="titulo-aprovacao" className={`${card} flex max-w-3xl flex-col gap-3 p-4`}>
            <h2 id="titulo-aprovacao" className="text-lg font-semibold">
              Aprovar a aba
            </h2>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={conferido} onChange={(e) => setConferido(e.target.checked)} className="mt-1 size-4" />
              <span>Conferi a amostra e as linhas com alerta contra a planilha de origem.</span>
            </label>
            {resumo.com_alerta > 0 ? (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={incluirAlertas}
                  onChange={(e) => setIncluirAlertas(e.target.checked)}
                  className="mt-1 size-4"
                />
                <span>Aprovar também as {resumo.com_alerta} linhas com alerta (exige justificativa).</span>
              </label>
            ) : null}
            {incluirAlertas ? (
              <label className="flex flex-col gap-1 text-sm font-medium">
                Justificativa
                <textarea
                  value={justificativa}
                  onChange={(e) => setJustificativa(e.target.value)}
                  rows={3}
                  maxLength={500}
                  className={`${campo} py-2 font-normal`}
                />
              </label>
            ) : null}
            {erroAcao ? (
              <Alerta tom="danger" titulo="Não foi possível aprovar">
                {erroAcao}
              </Alerta>
            ) : null}
            <div>
              <button type="button" className={botao.primario} disabled={!conferido || enviando || quantidade === 0} onClick={aprovar}>
                {enviando ? "Aprovando…" : `Aprovar ${quantidade} ${quantidade === 1 ? "linha" : "linhas"}`}
              </button>
            </div>
            <p className="text-xs text-muted">
              Cada linha aprovada fica registrada na auditoria com o seu nome e a data. Linhas rejeitadas ou já revisadas não mudam.
            </p>
          </section>
        </>
      )}
    </>
  );
}
