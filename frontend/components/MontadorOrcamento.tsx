"use client";

import { useState } from "react";
import { botao, campo, card, NaoIdentificado } from "@/components/ui";
import { AJUSTE_PADRAO, type AjusteMaterial, type MapaAjustes } from "@/lib/ajustes-orcamento";
import { NOME_ESTATISTICA, valorDaEstatistica } from "@/lib/estatistica";
import { casasDaUnidade, formatarMoeda } from "@/lib/formato";
import type { Estatistica, ItemOrcamento, Material } from "@/lib/tipos";

const ESTATISTICAS: Estatistica[] = ["mediana", "media", "moda"];

function lerDecimal(texto: string): number | null {
  // "1.234,5" ou "1234,5" (pt-BR); sem vírgula, o ponto é o separador decimal.
  const bruto = texto.trim();
  const t = bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto;
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function paraTexto(v: number, casas: number) {
  return v.toFixed(casas).replace(".", ",");
}

type MontadorOrcamentoProps = {
  materiais: Material[];
  ajustes: MapaAjustes;
  aoMudarAjustes: (ajustes: MapaAjustes) => void;
  nome: string;
  aoMudarNome: (nome: string) => void;
  salvando: boolean;
  aoSalvar: (nome: string, itens: ItemOrcamento[]) => void;
};

/** Sugestão de orçamento (M13): mediana por padrão; o orçamentista ajusta antes de salvar. */
export function MontadorOrcamento({
  materiais,
  ajustes,
  aoMudarAjustes,
  nome,
  aoMudarNome,
  salvando,
  aoSalvar,
}: MontadorOrcamentoProps) {
  const [erro, setErro] = useState<string | null>(null);

  function atualizar(chave: string, parcial: Partial<AjusteMaterial>) {
    aoMudarAjustes({
      ...ajustes,
      [chave]: { ...AJUSTE_PADRAO, ...ajustes[chave], ...parcial },
    });
  }

  const linhas = materiais.map((m) => {
    const aj = { ...AJUSTE_PADRAO, ...ajustes[m.chave] };
    const casas = casasDaUnidade(m.unidade);
    const qtdSugerida = valorDaEstatistica(m.quantidade, aj.estQtd);
    const custoSugerido = m.custo ? valorDaEstatistica(m.custo, aj.estCusto) : null;
    const qtd = aj.qtdTexto !== undefined ? lerDecimal(aj.qtdTexto) : qtdSugerida;
    const custo = aj.custoTexto !== undefined ? lerDecimal(aj.custoTexto) : custoSugerido;
    return { m, aj, casas, qtdSugerida, custoSugerido, qtd, custo };
  });

  const incluidas = linhas.filter((l) => l.aj.incluir);
  const invalidas = incluidas.filter((l) => l.qtd === null);
  const total = incluidas.reduce((s, l) => s + (l.qtd ?? 0) * (l.custo ?? 0), 0);
  const semCusto = incluidas.filter((l) => l.custo === null).length;

  function salvar() {
    if (!nome.trim()) {
      setErro("Dê um nome ao orçamento.");
      return;
    }
    if (incluidas.length === 0) {
      setErro("Inclua pelo menos um item.");
      return;
    }
    if (invalidas.length > 0) {
      setErro(`Informe a quantidade de: ${invalidas.map((l) => l.m.descricao).join(", ")}.`);
      return;
    }
    setErro(null);
    aoSalvar(
      nome.trim(),
      incluidas.map((l) => ({
        chave: l.m.chave,
        descricao: l.m.descricao,
        unidade: l.m.unidade,
        estatisticaQuantidade: l.aj.estQtd,
        estatisticaCusto: l.aj.estCusto,
        quantidade: l.qtd as number,
        custoUnitario: l.custo,
        ajustado: l.aj.qtdTexto !== undefined || l.aj.custoTexto !== undefined,
        n: l.m.quantidade.n,
        obras: [...new Set(l.m.usos.map((u) => u.obraNome))],
        origens: l.m.usos.map((u) => u.origem),
      })),
    );
  }

  const colunas = "md:grid-cols-[2.75rem_minmax(0,1.3fr)_minmax(0,1.7fr)_minmax(0,1.7fr)_8.5rem]";
  const rotuloCampo = "text-xs font-medium text-muted md:sr-only";

  return (
    <div className="flex flex-col gap-3">
      <div className={`${card} overflow-hidden`}>
        {/* Cabeçalho das colunas: só no desktop (no celular cada campo tem rótulo próprio). */}
        <div aria-hidden="true" className={`hidden bg-surface-muted px-3 text-xs tracking-wide text-muted uppercase md:grid md:h-10 md:items-center md:gap-3 ${colunas}`}>
          <span>Incluir</span>
          <span>Material</span>
          <span>Quantidade</span>
          <span>Custo unitário</span>
          <span className="text-right">Total</span>
        </div>
        <ul className="divide-y divide-border">
          {linhas.map(({ m, aj, casas, qtdSugerida, custoSugerido, qtd, custo }) => {
            const idBase = `item-${m.chave.replace(/[^a-z0-9]/gi, "")}`;
            return (
              <li
                key={m.chave}
                className={`grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-2 gap-y-3 p-3 md:items-start md:gap-3 ${colunas} ${aj.incluir ? "" : "bg-surface-muted/50"}`}
              >
                <label className="flex size-11 cursor-pointer items-center justify-center md:h-9 md:min-w-6 md:justify-start">
                  <input
                    type="checkbox"
                    checked={aj.incluir}
                    onChange={(e) => atualizar(m.chave, { incluir: e.target.checked })}
                    className="size-5 accent-[var(--primary)] md:size-4"
                  />
                  <span className="sr-only">Incluir {m.descricao}</span>
                </label>
                <div className={`min-w-0 self-center md:self-start md:pt-1.5 ${aj.incluir ? "" : "opacity-60"}`}>
                  <p id={`${idBase}-nome`} className="font-medium">{m.descricao}</p>
                  <p className="text-xs text-muted">
                    {m.unidade} · n = {m.quantidade.n}
                    {m.quantidade.n === 1 ? " (sem base estatística)" : ""}
                  </p>
                </div>

                <div className={`col-span-2 flex flex-col gap-1 md:col-span-1 ${aj.incluir ? "" : "opacity-60"}`}>
                  <span className={rotuloCampo} aria-hidden="true">Quantidade</span>
                  <div className="flex items-center gap-2">
                    <label htmlFor={`${idBase}-est-q`} className="sr-only">
                      Estatística da quantidade de {m.descricao}
                    </label>
                    <select
                      id={`${idBase}-est-q`}
                      value={aj.estQtd}
                      disabled={!aj.incluir}
                      onChange={(e) => atualizar(m.chave, { estQtd: e.target.value as Estatistica, qtdTexto: undefined })}
                      className={`${campo} h-11 shrink-0 px-2 text-sm md:h-9 md:text-xs`}
                    >
                      {ESTATISTICAS.map((e) => (
                        <option key={e} value={e} disabled={valorDaEstatistica(m.quantidade, e) === null}>
                          {NOME_ESTATISTICA[e]}
                          {valorDaEstatistica(m.quantidade, e) === null ? " (sem moda)" : ""}
                        </option>
                      ))}
                    </select>
                    <label htmlFor={`${idBase}-q`} className="sr-only">
                      Quantidade de {m.descricao}, em {m.unidade}
                    </label>
                    <input
                      id={`${idBase}-q`}
                      inputMode="decimal"
                      disabled={!aj.incluir}
                      value={aj.qtdTexto ?? (qtdSugerida === null ? "" : paraTexto(qtdSugerida, casas))}
                      onChange={(e) => atualizar(m.chave, { qtdTexto: e.target.value })}
                      aria-invalid={aj.incluir && qtd === null}
                      className={`${campo} h-11 min-w-0 flex-1 text-right tabular-nums md:h-9 ${aj.incluir && qtd === null ? "border-danger" : ""}`}
                    />
                    <span className="w-8 shrink-0 text-muted">{m.unidade}</span>
                  </div>
                  {aj.qtdTexto !== undefined ? (
                    <button
                      type="button"
                      onClick={() => atualizar(m.chave, { qtdTexto: undefined })}
                      className="min-h-6 self-start text-xs text-primary hover:underline"
                    >
                      Ajustado. Voltar à {NOME_ESTATISTICA[aj.estQtd].toLowerCase()}
                    </button>
                  ) : null}
                </div>

                <div className={`col-span-2 flex flex-col gap-1 md:col-span-1 ${aj.incluir ? "" : "opacity-60"}`}>
                  <span className={rotuloCampo} aria-hidden="true">Custo unitário</span>
                  {m.custo ? (
                    <div className="flex items-center gap-2">
                      <label htmlFor={`${idBase}-est-c`} className="sr-only">
                        Estatística do custo de {m.descricao}
                      </label>
                      <select
                        id={`${idBase}-est-c`}
                        value={aj.estCusto}
                        disabled={!aj.incluir}
                        onChange={(e) => atualizar(m.chave, { estCusto: e.target.value as Estatistica, custoTexto: undefined })}
                        className={`${campo} h-11 shrink-0 px-2 text-sm md:h-9 md:text-xs`}
                      >
                        {ESTATISTICAS.map((e) => (
                          <option key={e} value={e} disabled={valorDaEstatistica(m.custo!, e) === null}>
                            {NOME_ESTATISTICA[e]}
                            {valorDaEstatistica(m.custo!, e) === null ? " (sem moda)" : ""}
                          </option>
                        ))}
                      </select>
                      <span className="text-muted" aria-hidden="true">R$</span>
                      <label htmlFor={`${idBase}-c`} className="sr-only">
                        Custo unitário de {m.descricao}, em reais
                      </label>
                      <input
                        id={`${idBase}-c`}
                        inputMode="decimal"
                        disabled={!aj.incluir}
                        value={aj.custoTexto ?? (custoSugerido === null ? "" : paraTexto(custoSugerido, 2))}
                        onChange={(e) => atualizar(m.chave, { custoTexto: e.target.value })}
                        className={`${campo} h-11 min-w-0 flex-1 text-right tabular-nums md:h-9`}
                      />
                    </div>
                  ) : (
                    <p className="md:pt-1.5"><NaoIdentificado /></p>
                  )}
                  {aj.custoTexto !== undefined ? (
                    <button
                      type="button"
                      onClick={() => atualizar(m.chave, { custoTexto: undefined })}
                      className="min-h-6 self-start text-xs text-primary hover:underline"
                    >
                      Ajustado. Voltar à {NOME_ESTATISTICA[aj.estCusto].toLowerCase()}
                    </button>
                  ) : null}
                </div>

                <p className={`col-span-2 flex items-baseline justify-between gap-2 border-t border-dashed border-border pt-2 md:col-span-1 md:block md:border-0 md:pt-1.5 md:text-right ${aj.incluir ? "" : "opacity-60"}`}>
                  <span className="text-xs font-medium text-muted md:sr-only">Total do item</span>
                  <span className="tabular-nums">
                    {qtd !== null && custo !== null ? formatarMoeda(qtd * custo) : <NaoIdentificado />}
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      </div>

      <div className={`${card} sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex flex-col gap-2 p-2 md:bottom-0 md:flex-row md:items-end md:gap-3 md:p-3`}>
        <div className="flex min-w-0 flex-1 flex-col gap-1 md:max-w-md">
          <label htmlFor="nome-orcamento" className="text-sm font-medium">
            Nome do orçamento
          </label>
          <input
            id="nome-orcamento"
            value={nome}
            onChange={(e) => aoMudarNome(e.target.value)}
            aria-describedby={erro ? "erro-orcamento" : undefined}
            className={`${campo} h-11`}
          />
        </div>
        <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
          <p className="font-semibold tabular-nums">
            {incluidas.length} itens · Total {formatarMoeda(total)}
          </p>
          {semCusto ? (
            <p className="text-xs text-muted">
              {semCusto} {semCusto === 1 ? "item sem custo identificado" : "itens sem custo identificado"}
            </p>
          ) : null}
        </div>
        <button type="button" onClick={salvar} disabled={salvando} className={`${botao.primario} h-11 shrink-0`}>
          {salvando ? "Salvando…" : "Salvar orçamento"}
        </button>
      </div>
      {erro ? (
        <p id="erro-orcamento" role="alert" className="text-sm text-danger">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
