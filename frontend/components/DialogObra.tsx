"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { FichaObra } from "@/components/FichaObra";
import { botao } from "@/components/ui";
import type { ObraSemelhante } from "@/lib/tipos";

/** Dialog de detalhes do projeto (M10), com a origem de cada valor. */
export function DialogObra({
  item,
  aoFechar,
}: {
  item: ObraSemelhante | null;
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
                Exportar PDF ↗
              </Link>
              <button type="button" onClick={aoFechar} className={botao.pequeno}>
                Fechar
              </button>
            </div>
          </div>
          <div className="p-4">
            <FichaObra obra={item.obra} semelhante={item} />
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
