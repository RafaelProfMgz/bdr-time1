"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { FichaObra } from "@/components/FichaObra";
import { HistoricoDaObra } from "@/components/historico/HistoricoDaObra";
import { botao } from "@/components/ui";
import type { ObraSemelhante } from "@/lib/tipos";

/**
 * Dialog de detalhes do projeto (M10), com a origem de cada valor: campos de projeto, itens de
 * planilha e, abaixo, todos os dados das planilhas da obra (propostas, histórico, custos,
 * armazéns, orçamento), as mesmas abas da ficha completa.
 */
export function DialogObra({
  item,
  empresa,
  aoFechar,
}: {
  item: ObraSemelhante | null;
  empresa: string | undefined;
  aoFechar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (item && !d.open) d.showModal();
    if (!item && d.open) d.close();
  }, [item]);

  return (
    <dialog
      ref={ref}
      onClose={aoFechar}
      aria-labelledby="titulo-dialog-obra"
      className="m-auto max-h-[90vh] w-[min(64rem,calc(100vw-2rem))] rounded-lg border border-border bg-surface p-0 text-foreground shadow-lg"
    >
      {item ? (
        <div className="flex flex-col">
          <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border bg-surface p-4">
            <div>
              <h2 id="titulo-dialog-obra" className="text-xl font-semibold">
                {item.obra.nome}
              </h2>
              <p className="text-xs text-muted">
                {item.obra.tipologia} · similaridade {item.similaridade}%
              </p>
            </div>
            <div className="flex gap-2">
              <Link href={`/obras/${item.obra.id}`} target="_blank" className={botao.pequeno}>
                Ficha completa e PDF ↗
              </Link>
              <button type="button" onClick={aoFechar} className={botao.pequeno}>
                Fechar
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-8 p-4">
            <FichaObra obra={item.obra} semelhante={item} />
            {empresa ? <HistoricoDaObra key={item.obra.id} empresa={empresa} obraId={Number(item.obra.id)} /> : null}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
