"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FraseGuia } from "@/components/guia/FraseGuia";
import { Carregando } from "@/components/historico/comum";
import { ModoFoco } from "@/components/revisao/ModoFoco";
import { ProgressoDaAba, TabelaDeLinhas } from "@/components/revisao/comum";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import { Alerta, botao, campo, card } from "@/components/ui";
import { consultarAcervo } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { rotas } from "@/lib/rotas";
import {
  aprovarAba, caminhoDaAba, linhasAAprovar, ROTULO_ALERTA, type Alerta as TipoAlerta, type AprovacaoDaAba, type DetalheDaAba,
} from "@/lib/revisao";

const VOLTAR = (
  <Link href={rotas.revisao()} scroll={false} className={botao.secundario}>
    Voltar para a fila
  </Link>
);

/**
 * Aprovação em lote de uma aba: o revisor confere as linhas com alerta e uma amostra das demais e
 * aprova tudo de uma vez. Linhas com alerta só entram com justificativa.
 */
export function RevisaoDaAba() {
  const { ler } = useParametrosUrl();
  const documento = Number(ler("documento"));
  const aba = ler("aba") ?? "";
  const valido = Number.isInteger(documento) && documento > 0 && aba !== "";
  const empresaId = empresaAtiva(useSessao())?.id;
  const chave = `${empresaId ?? ""}:${documento}:${aba}`;
  const [consulta, setConsulta] = useState<{ chave: string; detalhe?: DetalheDaAba; erro?: string } | null>(null);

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

  return <RevisaoCarregada key={chave} empresaId={empresaId} documento={documento} aba={aba} detalhe={atual.detalhe} />;
}

function RevisaoCarregada({ empresaId, documento, aba, detalhe }: { empresaId: string; documento: number; aba: string; detalhe: DetalheDaAba }) {
  const [modo, setModo] = useState<"tabela" | "foco">("tabela");
  const [conferido, setConferido] = useState(false);
  const [incluirAlertas, setIncluirAlertas] = useState(false);
  const [justificativa, setJustificativa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [aprovada, setAprovada] = useState<AprovacaoDaAba | null>(null);
  const caixaConferi = useRef<HTMLInputElement>(null);
  const { resumo, linhas_com_alerta: comAlerta, amostra } = detalhe;
  const quantidade = linhasAAprovar(resumo, incluirAlertas);
  const porTipo = useMemo(() => {
    const contagem = new Map<TipoAlerta, number>();
    for (const l of comAlerta) for (const a of l.alertas) contagem.set(a, (contagem.get(a) ?? 0) + 1);
    return [...contagem.entries()].sort((x, y) => y[1] - x[1]);
  }, [comAlerta]);

  const aprovar = useCallback(async () => {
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
  }, [empresaId, documento, aba, incluirAlertas, justificativa]);

  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || enviando || quantidade === 0 || aprovada) return;
      e.preventDefault();
      if (!conferido) {
        setErroAcao("Marque que conferiu a amostra e as linhas com alerta antes de aprovar.");
        caixaConferi.current?.focus();
        return;
      }
      void aprovar();
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aprovar, conferido, enviando, quantidade, aprovada]);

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

  return (
    <>
      <title>{`Revisar ${resumo.aba} | TRAÇO`}</title>
      <FraseGuia
        titulo={`Aba ${resumo.aba}`}
        texto={
          <>
            <span className="font-mono text-sm">{resumo.nome_arquivo}</span>, {resumo.pendentes}{" "}
            {resumo.pendentes === 1 ? "linha pendente" : "linhas pendentes"} de {resumo.total}
          </>
        }
        acoes={VOLTAR}
      />
      <ProgressoDaAba
        revisadas={resumo.aprovados + resumo.corrigidos + resumo.rejeitados}
        total={resumo.total}
        rotulo="Linhas revisadas nesta aba"
      />

      {resumo.pendentes === 0 ? (
        <p className={`${card} p-6 text-muted`}>Esta aba não tem linhas pendentes.</p>
      ) : (
        <>
          <section aria-label="Resumo da aba" className={`${card} quadriculado flex flex-col gap-4 p-4 sm:p-6`}>
            <dl className="grid grid-cols-3">
              <div className="flex min-w-0 flex-col gap-1 pr-4">
                <dt className="order-2 text-sm text-muted">pendentes de {resumo.total}</dt>
                <dd className="numero-kpi order-1 text-[1.75rem] sm:text-[2.25rem]">{resumo.pendentes}</dd>
              </div>
              <div className="flex min-w-0 flex-col gap-1 border-l border-border px-4">
                <dt className="order-2 text-sm text-muted">com alerta</dt>
                <dd className={`numero-kpi order-1 text-[1.75rem] sm:text-[2.25rem] ${resumo.com_alerta ? "text-warning" : ""}`}>{resumo.com_alerta}</dd>
              </div>
              <div className="flex min-w-0 flex-col gap-1 border-l border-border pl-4">
                <dt className="order-2 text-sm text-muted">sem alerta</dt>
                <dd className="numero-kpi order-1 text-[1.75rem] sm:text-[2.25rem]">{resumo.pendentes - resumo.com_alerta}</dd>
              </div>
            </dl>
            {porTipo.length ? (
              <ul aria-label="Alertas por tipo" className="flex flex-wrap gap-2">
                {porTipo.map(([tipo, n]) => (
                  <li key={tipo} className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-warning px-2.5 py-1 text-xs font-medium text-warning">
                    {ROTULO_ALERTA[tipo]}
                    <span className="tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {resumo.com_alerta > comAlerta.length ? (
              <p className="text-xs text-muted">Contagem por tipo das {comAlerta.length} primeiras linhas com alerta.</p>
            ) : null}
          </section>

          <div role="group" aria-label="Modo de conferência" className="inline-flex self-start rounded-lg border border-border-input bg-surface p-1">
            {(
              [
                ["tabela", "Tabela"],
                ["foco", "Uma linha por vez"],
              ] as const
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                aria-pressed={modo === valor}
                onClick={() => setModo(valor)}
                className={`inline-flex min-h-9 items-center rounded px-3 text-sm font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-[759px]:min-h-10 ${
                  modo === valor ? "bg-primary-soft text-primary-text" : "text-muted hover:bg-surface-muted hover:text-foreground"
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>

          {modo === "foco" ? (
            <>
              <p className="text-sm text-muted">
                As linhas com alerta (unidade desconhecida, valor fora da faixa ou descrição vazia) vêm primeiro e ficam de fora da
                aprovação, a menos que você as inclua com justificativa.
              </p>
              <ModoFoco linhas={[...comAlerta, ...amostra]} />
            </>
          ) : (
            <>
          <section aria-labelledby="titulo-alertas" className={`${card} flex flex-col`}>
            <h2 id="titulo-alertas" className="px-4 pt-4 text-lg">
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
            <h2 id="titulo-amostra" className="px-4 pt-4 text-lg">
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
            </>
          )}

          <section aria-labelledby="titulo-aprovacao" className={`${card} flex max-w-3xl flex-col gap-3 p-4`}>
            <h2 id="titulo-aprovacao" className="text-lg">
              Aprovar a aba
            </h2>
            <label className="flex items-start gap-2 text-sm">
              <input ref={caixaConferi} type="checkbox" checked={conferido} onChange={(e) => setConferido(e.target.checked)} className="mt-1 size-5" />
              <span>Conferi a amostra e as linhas com alerta contra a planilha de origem.</span>
            </label>
            {resumo.com_alerta > 0 ? (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={incluirAlertas}
                  onChange={(e) => setIncluirAlertas(e.target.checked)}
                  className="mt-1 size-5"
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
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={botao.primario} disabled={!conferido || enviando || quantidade === 0} onClick={() => void aprovar()}>
                {enviando ? "Aprovando…" : `Aprovar ${quantidade} ${quantidade === 1 ? "linha" : "linhas"}`}
              </button>
              <span className="text-xs text-muted">
                ou <kbd className="rounded border border-border-input bg-surface-muted px-1.5 py-0.5 font-mono">Ctrl</kbd>
                {" + "}
                <kbd className="rounded border border-border-input bg-surface-muted px-1.5 py-0.5 font-mono">Enter</kbd>
              </span>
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
