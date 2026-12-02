"use client";

import { Download, LoaderCircle } from "lucide-react";
import { useId, useState } from "react";
import { Alerta, botao, campo, card } from "@/components/ui";
import {
  exportarReferencias,
  MAXIMO_ITENS_EXPORTADOS,
  MAXIMO_JUSTIFICATIVA,
  type FormatoDeExportacao,
} from "@/lib/exportacao";

function IconeDoBotao({ ocupado }: { ocupado: boolean }) {
  return ocupado
    ? <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
    : <Download aria-hidden="true" className="size-4" />;
}

/** Leva os itens revisados das referências selecionadas para a planilha orçamentária (XLSX) ou para uso genérico (CSV). */
export function ExportarReferencias({ empresaId, ids }: { empresaId?: string; ids: string[] }) {
  const id = useId();
  const [justificativa, setJustificativa] = useState("");
  const [exportando, setExportando] = useState<FormatoDeExportacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<string | null>(null);

  const excedeu = ids.length > MAXIMO_ITENS_EXPORTADOS;
  const bloqueado = !empresaId || ids.length === 0 || excedeu || exportando !== null;

  async function exportar(formato: FormatoDeExportacao) {
    if (!empresaId || bloqueado) return;
    setExportando(formato);
    setErro(null);
    setFeito(null);
    try {
      await exportarReferencias(empresaId, ids, justificativa, formato);
      setFeito(`Arquivo ${formato.toUpperCase()} gerado com ${ids.length} ${ids.length === 1 ? "item" : "itens"}.`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível exportar.");
    } finally {
      setExportando(null);
    }
  }

  return (
    <section aria-labelledby={`${id}-titulo`} className={`${card} flex flex-col gap-3 p-4`}>
      <div>
        <h3 id={`${id}-titulo`} className="font-semibold">Exportar referências</h3>
        <p className="text-sm text-muted">
          Uma linha por item revisado das obras selecionadas, com valor, unidade, obra, arquivo, revisão, página,
          status de validação e justificativa.
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-justificativa`} className="text-xs font-medium">
          Justificativa ou ajuste (opcional, vale para todas as linhas)
        </label>
        <textarea
          id={`${id}-justificativa`}
          rows={2}
          maxLength={MAXIMO_JUSTIFICATIVA}
          value={justificativa}
          onChange={(e) => setJustificativa(e.target.value)}
          className={`${campo} min-h-16 py-2`}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={botao.primario} disabled={bloqueado} onClick={() => void exportar("xlsx")}>
          <IconeDoBotao ocupado={exportando === "xlsx"} />
          Exportar XLSX
        </button>
        <button type="button" className={botao.secundario} disabled={bloqueado} onClick={() => void exportar("csv")}>
          <IconeDoBotao ocupado={exportando === "csv"} />
          Exportar CSV
        </button>
        <span className="text-xs text-muted">
          {ids.length} {ids.length === 1 ? "item" : "itens"} nas obras selecionadas
        </span>
      </div>
      {excedeu ? (
        <Alerta tom="warning" titulo="Itens demais para um arquivo">
          Selecione menos obras: o limite é de {MAXIMO_ITENS_EXPORTADOS} itens por exportação.
        </Alerta>
      ) : null}
      {erro ? <Alerta tom="danger" titulo="Não foi possível exportar">{erro}</Alerta> : null}
      <p role="status" className="text-sm empty:hidden">{feito}</p>
    </section>
  );
}
