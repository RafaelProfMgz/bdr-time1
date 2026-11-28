"use client";

import { useState } from "react";
import { botao, campo, card, NaoIdentificado } from "@/components/ui";
import { NOME_ESTATISTICA, valorDaEstatistica } from "@/lib/estatistica";
import { casasDaUnidade, formatarMoeda } from "@/lib/formato";
import type { Estatistica, ItemOrcamento, Material } from "@/lib/tipos";

type Ajuste = {
  incluir: boolean;
  estQtd: Estatistica;
  estCusto: Estatistica;
  /** Texto digitado pelo orçamentista; undefined = usa o valor sugerido. */
  qtdTexto?: string;
  custoTexto?: string;
};

const PADRAO: Ajuste = { incluir: true, estQtd: "mediana", estCusto: "mediana" };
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

/** Sugestão de orçamento (M13): mediana por padrão; o orçamentista ajusta antes de salvar. */
export function MontadorOrcamento({
  materiais,
  nomeSugerido,
  salvando,
  aoSalvar,
}: {
  materiais: Material[];
  nomeSugerido: string;
  salvando: boolean;
  aoSalvar: (nome: string, itens: ItemOrcamento[]) => void;
}) {
  const [ajustes, setAjustes] = useState<Record<string, Ajuste>>({});
  const [nome, setNome] = useState(nomeSugerido);
  const [erro, setErro] = useState<string | null>(null);

  function atualizar(chave: string, parcial: Partial<Ajuste>) {
    setAjustes((a) => ({ ...a, [chave]: { ...PADRAO, ...a[chave], ...parcial } }));
  }

  const linhas = materiais.map((m) => {
    const aj = { ...PADRAO, ...ajustes[m.chave] };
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

  return (
    <div className="flex flex-col gap-4">
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full min-w-[56rem] text-left">
          <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
            <tr>
              <th className="h-10 px-3 font-medium">Incluir</th>
              <th className="h-10 px-3 font-medium">Material</th>
              <th className="h-10 px-3 font-medium">Quantidade</th>
              <th className="h-10 px-3 font-medium">Custo unitário</th>
              <th className="h-10 px-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map(({ m, aj, casas, qtdSugerida, custoSugerido, qtd, custo }) => {
              const idBase = `item-${m.chave.replace(/[^a-z0-9]/gi, "")}`;
              return (
                <tr
                  key={m.chave}
                  className={`border-t border-border align-top ${aj.incluir ? "" : "opacity-60"}`}
                >
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={aj.incluir}
                      onChange={(e) => atualizar(m.chave, { incluir: e.target.checked })}
                      aria-label={`Incluir ${m.descricao}`}
                      className="mt-2 size-4 accent-[var(--primary)]"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-medium">{m.descricao}</p>
                    <p className="text-xs text-muted">
                      {m.unidade} · n = {m.quantidade.n}
                      {m.quantidade.n === 1 ? " (sem base estatística)" : ""}
                    </p>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <label htmlFor={`${idBase}-est-q`} className="sr-only">
                        Estatística da quantidade de {m.descricao}
                      </label>
                      <select
                        id={`${idBase}-est-q`}
                        value={aj.estQtd}
                        disabled={!aj.incluir}
                        onChange={(e) =>
                          atualizar(m.chave, { estQtd: e.target.value as Estatistica, qtdTexto: undefined })
                        }
                        className={`${campo} h-8 px-2 text-xs`}
                      >
                        {ESTATISTICAS.map((e) => (
                          <option key={e} value={e} disabled={valorDaEstatistica(m.quantidade, e) === null}>
                            {NOME_ESTATISTICA[e]}
                            {valorDaEstatistica(m.quantidade, e) === null ? " (sem moda)" : ""}
                          </option>
                        ))}
                      </select>
                      <label htmlFor={`${idBase}-q`} className="sr-only">
                        Quantidade de {m.descricao}
                      </label>
                      <input
                        id={`${idBase}-q`}
                        inputMode="decimal"
                        disabled={!aj.incluir}
                        value={aj.qtdTexto ?? (qtdSugerida === null ? "" : paraTexto(qtdSugerida, casas))}
                        onChange={(e) => atualizar(m.chave, { qtdTexto: e.target.value })}
                        aria-invalid={aj.incluir && qtd === null}
                        className={`${campo} h-8 w-32 text-right font-mono tabular-nums ${aj.incluir && qtd === null ? "border-danger" : ""}`}
                      />
                      <span className="text-muted">{m.unidade}</span>
                    </div>
                    {aj.qtdTexto !== undefined ? (
                      <button
                        type="button"
                        onClick={() => atualizar(m.chave, { qtdTexto: undefined })}
                        className="mt-1 text-xs text-primary hover:underline"
                      >
                        Ajustado. Voltar à {NOME_ESTATISTICA[aj.estQtd].toLowerCase()}
                      </button>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    {m.custo ? (
                      <div className="flex items-center gap-2">
                        <label htmlFor={`${idBase}-est-c`} className="sr-only">
                          Estatística do custo de {m.descricao}
                        </label>
                        <select
                          id={`${idBase}-est-c`}
                          value={aj.estCusto}
                          disabled={!aj.incluir}
                          onChange={(e) =>
                            atualizar(m.chave, { estCusto: e.target.value as Estatistica, custoTexto: undefined })
                          }
                          className={`${campo} h-8 px-2 text-xs`}
                        >
                          {ESTATISTICAS.map((e) => (
                            <option key={e} value={e} disabled={valorDaEstatistica(m.custo!, e) === null}>
                              {NOME_ESTATISTICA[e]}
                              {valorDaEstatistica(m.custo!, e) === null ? " (sem moda)" : ""}
                            </option>
                          ))}
                        </select>
                        <span className="text-muted">R$</span>
                        <label htmlFor={`${idBase}-c`} className="sr-only">
                          Custo unitário de {m.descricao}
                        </label>
                        <input
                          id={`${idBase}-c`}
                          inputMode="decimal"
                          disabled={!aj.incluir}
                          value={aj.custoTexto ?? (custoSugerido === null ? "" : paraTexto(custoSugerido, 2))}
                          onChange={(e) => atualizar(m.chave, { custoTexto: e.target.value })}
                          className={`${campo} h-8 w-28 text-right font-mono tabular-nums`}
                        />
                      </div>
                    ) : (
                      <NaoIdentificado />
                    )}
                    {aj.custoTexto !== undefined ? (
                      <button
                        type="button"
                        onClick={() => atualizar(m.chave, { custoTexto: undefined })}
                        className="mt-1 text-xs text-primary hover:underline"
                      >
                        Ajustado. Voltar à {NOME_ESTATISTICA[aj.estCusto].toLowerCase()}
                      </button>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 pt-3 text-right font-mono tabular-nums">
                    {qtd !== null && custo !== null ? formatarMoeda(qtd * custo) : <NaoIdentificado />}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-border bg-surface-muted">
              <td colSpan={4} className="h-10 px-3 font-semibold">
                Total ({incluidas.length} itens{semCusto ? `, ${semCusto} sem custo identificado` : ""})
              </td>
              <td className="h-10 px-3 text-right font-mono font-semibold tabular-nums">{formatarMoeda(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-full max-w-md flex-col gap-1">
          <label htmlFor="nome-orcamento" className="font-medium">
            Nome do orçamento
          </label>
          <input
            id="nome-orcamento"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            aria-describedby={erro ? "erro-orcamento" : undefined}
            className={`${campo} h-10`}
          />
        </div>
        <button type="button" onClick={salvar} disabled={salvando} className={botao.primario}>
          {salvando ? "Salvando…" : "Salvar orçamento"}
        </button>
      </div>
      {erro ? (
        <p id="erro-orcamento" role="alert" className="text-xs text-danger">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
