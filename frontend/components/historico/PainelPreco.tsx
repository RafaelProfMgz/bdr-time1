"use client";

import { useEffect, useState } from "react";
import { Carregando, Moeda, Numero, OrigemImportada, OrigemValor, SeloRevisao, casasPara } from "@/components/historico/comum";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/shadcn/sheet";
import { Alerta, botao, campo, card, Texto } from "@/components/ui";
import { consultarAcervo } from "@/lib/api";
import { formatarData, formatarNumero, formatarNumeroLivre } from "@/lib/formato";
import { revisarPreco, type CorrecaoPreco, type PrecoDetalhe } from "@/lib/historico";

type Modo = "ver" | "corrigir" | "rejeitar";

const ROTULO_ACAO: Record<string, string> = {
  aprovar: "Aprovado",
  corrigir: "Corrigido",
  rejeitar: "Rejeitado",
  importar: "Importado da planilha",
};

const ROTULO_CAMPO: Record<string, string> = {
  status: "Situação",
  descricao: "Descrição",
  unidade: "Unidade",
  preco_unitario: "Preço unitário",
  centro_custo_codigo: "Centro de custo",
};

function valorCelula(v: string | number | boolean | null): string {
  if (v === null) return "";
  if (typeof v === "number") return Number.isInteger(v) ? formatarNumero(v, 0) : formatarNumeroLivre(v, 6);
  return String(v);
}

/**
 * Detalhe de um preço da planilha num painel lateral: valores, linha de origem como está na planilha
 * (cabeçalho e valor de cada coluna), revisão atual e histórico. Permite aprovar, corrigir ou
 * rejeitar (corrigir e rejeitar pedem justificativa; tudo fica na auditoria).
 */
export function PainelPreco({
  empresa,
  precoId,
  aoFechar,
  aoRevisar,
}: {
  empresa: string;
  precoId: number | null;
  aoFechar: () => void;
  aoRevisar: (preco: PrecoDetalhe) => void;
}) {
  return (
    <Sheet open={precoId !== null} onOpenChange={(aberto) => !aberto && aoFechar()}>
      <SheetContent className="app-shell w-full overflow-y-auto bg-surface sm:max-w-xl">
        {precoId !== null ? (
          <ConteudoPreco key={precoId} empresa={empresa} precoId={precoId} aoRevisar={aoRevisar} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function ConteudoPreco({
  empresa,
  precoId,
  aoRevisar,
}: {
  empresa: string;
  precoId: number;
  aoRevisar: (preco: PrecoDetalhe) => void;
}) {
  const [preco, setPreco] = useState<PrecoDetalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>("ver");
  const [justificativa, setJustificativa] = useState("");
  const [correcao, setCorrecao] = useState<CorrecaoPreco>({});
  const [enviando, setEnviando] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);

  useEffect(() => {
    const abortar = new AbortController();
    consultarAcervo<PrecoDetalhe>(empresa, `/precos/${precoId}`, abortar.signal)
      .then((d) => {
        if (!abortar.signal.aborted) setPreco(d);
      })
      .catch((e: unknown) => {
        if (!abortar.signal.aborted) setErro(e instanceof Error ? e.message : "Preço indisponível.");
      });
    return () => abortar.abort();
  }, [empresa, precoId]);

  function iniciar(m: Modo) {
    setModo(m);
    setJustificativa("");
    setErroAcao(null);
    setCorrecao(
      preco && m === "corrigir"
        ? {
            descricao: preco.descricao,
            unidade: preco.unidade ?? "",
            preco_unitario: preco.preco_unitario ?? "",
            centro_custo_codigo: preco.centro_custo_codigo ?? "",
          }
        : {},
    );
  }

  async function enviar(acao: "aprovar" | "corrigir" | "rejeitar") {
    if (!preco || preco.id === null) return;
    if (acao !== "aprovar" && justificativa.trim().length < 5) {
      setErroAcao("Escreva uma justificativa com pelo menos 5 caracteres.");
      return;
    }
    let mudancas: CorrecaoPreco | null = null;
    if (acao === "corrigir") {
      const atual: CorrecaoPreco = {
        descricao: preco.descricao,
        unidade: preco.unidade ?? "",
        preco_unitario: preco.preco_unitario ?? "",
        centro_custo_codigo: preco.centro_custo_codigo ?? "",
      };
      const diferentes = Object.fromEntries(
        (Object.keys(correcao) as (keyof CorrecaoPreco)[])
          .filter((k) => {
            const novo = (correcao[k] ?? "").trim();
            if (k === "preco_unitario") return novo !== "" && Number(novo.replace(",", ".")) !== Number(atual[k] || NaN);
            return novo !== "" && novo !== (atual[k] ?? "");
          })
          .map((k) => [k, k === "preco_unitario" ? (correcao[k] ?? "").replace(",", ".") : (correcao[k] ?? "").trim()]),
      );
      if (!Object.keys(diferentes).length) {
        setErroAcao("Altere ao menos um valor para corrigir.");
        return;
      }
      mudancas = diferentes;
    }
    setEnviando(true);
    setErroAcao(null);
    try {
      const revisado = await revisarPreco(empresa, preco.id, acao, acao === "aprovar" ? null : justificativa.trim(), mudancas);
      setPreco(revisado);
      setModo("ver");
      aoRevisar(revisado);
    } catch (e) {
      setErroAcao(e instanceof Error ? e.message : "Não foi possível registrar a revisão.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
        <SheetHeader>
          <SheetTitle>{preco?.descricao ?? "Preço"}</SheetTitle>
          <SheetDescription>Preço de referência da planilha, com a linha de origem e a revisão.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-5 px-4 pb-6">
          {erro ? (
            <Alerta tom="danger" titulo="Preço indisponível">{erro}</Alerta>
          ) : !preco ? (
            <Carregando rotulo="Carregando preço…" />
          ) : (
            <>
              <section aria-label="Valores" className={`${card} p-3`}>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <div>
                    <dt className="text-xs text-muted">Preço unitário</dt>
                    <dd className="text-lg font-semibold"><Moeda valor={preco.preco_unitario} /></dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Unidade</dt>
                    <dd className="font-medium"><Texto valor={preco.unidade} /></dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Centro de custo</dt>
                    <dd className="font-mono"><Texto valor={preco.centro_custo_codigo} /></dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Qtd no orçamento</dt>
                    <dd><Numero valor={preco.quantidade} casas={casasPara(preco.quantidade)} /></dd>
                  </div>
                  <div className="col-span-2 flex flex-wrap items-center gap-2">
                    <SeloRevisao status={preco.status} />
                    {preco.revisado_por ? (
                      <span className="text-xs text-muted">
                        por {preco.revisado_por}
                        {preco.revisado_em ? ` em ${formatarData(preco.revisado_em)}` : ""}
                      </span>
                    ) : null}
                  </div>
                </dl>
                {preco.origem ? (
                  <p className="mt-2"><OrigemValor origem={preco.origem} /></p>
                ) : preco.importacao ? (
                  <p className="mt-2"><OrigemImportada origem={preco.importacao} /></p>
                ) : null}
              </section>

              <section aria-labelledby="titulo-linha-origem">
                <h3 id="titulo-linha-origem" className="mb-2 text-sm font-semibold">Linha na planilha de origem</h3>
                {preco.linha_planilha.length ? (
                  <dl className={`${card} divide-y divide-border text-sm`}>
                    {preco.linha_planilha.map((c) => (
                      <div key={c.coluna} className="flex items-baseline justify-between gap-3 px-3 py-1.5">
                        <dt className="text-muted">{c.cabecalho ?? `Coluna ${c.coluna}`}</dt>
                        <dd className="text-right font-medium break-words">{valorCelula(c.valor)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-muted">Linha bruta não encontrada para esta origem.</p>
                )}
              </section>

              <section aria-labelledby="titulo-revisar" className="flex flex-col gap-3">
                <h3 id="titulo-revisar" className="text-sm font-semibold">Revisar</h3>
                {modo === "ver" ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={botao.primario} disabled={enviando} onClick={() => void enviar("aprovar")}>
                      {enviando ? "Registrando…" : "Aprovar"}
                    </button>
                    <button type="button" className={botao.secundario} disabled={enviando} onClick={() => iniciar("corrigir")}>
                      Corrigir
                    </button>
                    <button type="button" className={botao.secundario} disabled={enviando} onClick={() => iniciar("rejeitar")}>
                      Rejeitar
                    </button>
                  </div>
                ) : (
                  <form
                    className={`${card} flex flex-col gap-3 p-3`}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void enviar(modo === "corrigir" ? "corrigir" : "rejeitar");
                    }}
                  >
                    {modo === "corrigir" ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {(["descricao", "unidade", "preco_unitario", "centro_custo_codigo"] as const).map((k) => (
                          <label key={k} className={`flex flex-col gap-1 text-sm font-medium ${k === "descricao" ? "sm:col-span-2" : ""}`}>
                            {ROTULO_CAMPO[k]}
                            <input
                              value={correcao[k] ?? ""}
                              inputMode={k === "preco_unitario" ? "decimal" : undefined}
                              onChange={(e) => setCorrecao((c) => ({ ...c, [k]: e.target.value }))}
                              className={`${campo} h-10 font-normal`}
                            />
                          </label>
                        ))}
                      </div>
                    ) : null}
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      Justificativa (obrigatória)
                      <textarea
                        value={justificativa}
                        onChange={(e) => setJustificativa(e.target.value)}
                        rows={3}
                        placeholder={modo === "corrigir" ? "Ex.: preço conferido na nota fiscal de 03/2026" : "Ex.: linha de total, não é um item"}
                        className={`${campo} py-2 font-normal`}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" className={botao.primario} disabled={enviando}>
                        {enviando ? "Registrando…" : modo === "corrigir" ? "Salvar correção" : "Rejeitar preço"}
                      </button>
                      <button type="button" className={botao.secundario} disabled={enviando} onClick={() => setModo("ver")}>
                        Cancelar
                      </button>
                    </div>
                  </form>
                )}
                {erroAcao ? (
                  <p role="alert" className="text-sm text-danger">{erroAcao}</p>
                ) : null}
              </section>

              <section aria-labelledby="titulo-historico-revisao">
                <h3 id="titulo-historico-revisao" className="mb-2 text-sm font-semibold">Histórico de revisões</h3>
                {preco.revisoes.length === 0 ? (
                  <p className="text-sm text-muted">Nenhuma revisão registrada nesta tela ainda.</p>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {preco.revisoes.map((r, i) => (
                      <li key={`${r.em}-${i}`} className={`${card} p-3 text-sm`}>
                        <p className="font-medium">
                          {ROTULO_ACAO[r.acao] ?? r.acao}
                          <span className="font-normal text-muted"> · {r.usuario ?? "usuário removido"} · {formatarData(r.em)}</span>
                        </p>
                        {r.justificativa ? <p className="mt-1">{r.justificativa}</p> : null}
                        {r.antes && r.depois ? (
                          <ul className="mt-1 text-xs text-muted">
                            {Object.keys(r.depois)
                              .filter((k) => k !== "status" && k in (r.antes ?? {}))
                              .map((k) => (
                                <li key={k}>
                                  {ROTULO_CAMPO[k] ?? k}: {String(r.antes?.[k] ?? "vazio")} → {String(r.depois?.[k] ?? "vazio")}
                                </li>
                              ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
    </>
  );
}
