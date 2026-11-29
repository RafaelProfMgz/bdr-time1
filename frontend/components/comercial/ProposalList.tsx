"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ROTULO_STATUS } from "@/lib/comercial/metrics";
import { buscarPropostas, type PropostaDetalhada } from "@/lib/comercial/proposal-details";
import { Button } from "./Button";

const TAMANHO = 25;

export function ProposalList({ titulo, lista, ano, onClose }: {
  titulo: string;
  lista: PropostaDetalhada[];
  ano: number | undefined;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(0);
  const filtradas = useMemo(() => buscarPropostas(lista, busca), [lista, busca]);
  const paginas = Math.max(1, Math.ceil(filtradas.length / TAMANHO));
  const atual = Math.min(pagina, paginas - 1);
  const inicio = atual * TAMANHO;

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="titulo-propostas"
      aria-describedby="descricao-propostas"
      onCancel={onClose}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-5xl overflow-hidden rounded-xl border border-border bg-surface p-0 text-foreground shadow-lg"
    >
      <div className="flex max-h-[90dvh] flex-col gap-4 p-4 sm:p-6">
        <header className="flex shrink-0 items-start justify-between gap-4">
          <div>
            <h2 id="titulo-propostas" className="text-lg font-semibold break-words">{titulo}</h2>
            <p id="descricao-propostas" className="mt-1 text-sm text-muted">
              {lista.length.toLocaleString("pt-BR")} propostas · {ano ?? "Todos os anos"}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={onClose}>Fechar</Button>
        </header>

        <div className="flex shrink-0 flex-col gap-1.5">
          <label htmlFor="busca-propostas" className="text-sm font-medium">Buscar propostas</label>
          <input
            id="busca-propostas"
            type="search"
            placeholder="Proposta, cliente ou obra…"
            className="h-10 rounded-md border border-border-input bg-background px-3 text-sm"
            value={busca}
            onChange={(event) => { setBusca(event.target.value); setPagina(0); }}
          />
        </div>

        <div className="min-h-0 overflow-auto" tabIndex={0} role="region" aria-label="Resultados da consulta de propostas">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="sticky top-0 bg-background text-muted">
              <tr>{["Proposta", "Cliente / Obra", "Situação", "Categoria / Segmento", "Local", "Orçamentista"].map((t) => <th key={t} scope="col" className="px-3 py-3 font-medium">{t}</th>)}</tr>
            </thead>
            <tbody>
              {filtradas.slice(inicio, inicio + TAMANHO).map((p) => (
                <tr key={p.id} className="border-t border-border align-top hover:bg-surface-muted">
                  <td className="px-3 py-3 font-mono whitespace-nowrap">{p.numero ?? "Não informado"}</td>
                  <td className="min-w-56 max-w-80 px-3 py-3 break-words"><span className="font-medium">{p.cliente ?? "Não informado"}</span><p className="mt-1 text-xs text-muted">{p.obra ?? "Obra não informada"}</p></td>
                  <td className="px-3 py-3">{ROTULO_STATUS[p.status] ?? p.status}</td>
                  <td className="px-3 py-3">{p.categoria ?? "Não informado"}<p className="mt-1 text-xs text-muted">{p.segmento ?? "Não informado"}</p></td>
                  <td className="px-3 py-3">{[p.municipio, p.estado].filter(Boolean).join(" / ") || "Não informado"}</td>
                  <td className="px-3 py-3">{p.orcamentista}</td>
                </tr>
              ))}
              {filtradas.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-muted">Nenhuma proposta encontrada.</td></tr>}
            </tbody>
          </table>
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <p className="text-sm text-muted" role="status">
            {filtradas.length ? `${inicio + 1}–${Math.min(inicio + TAMANHO, filtradas.length)}` : "0"} de {filtradas.length.toLocaleString("pt-BR")} propostas
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Página anterior" disabled={atual === 0} onClick={() => setPagina(atual - 1)}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-5"><path d="m14 6-6 6 6 6" /></svg>
            </Button>
            <span className="text-sm">{atual + 1} / {paginas}</span>
            <Button variant="outline" size="icon" aria-label="Próxima página" disabled={atual + 1 >= paginas} onClick={() => setPagina(atual + 1)}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-5"><path d="m10 6 6 6-6 6" /></svg>
            </Button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
