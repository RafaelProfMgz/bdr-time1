"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FichaObra } from "@/components/FichaObra";
import { botao, card } from "@/components/ui";
import { obterObra } from "@/lib/servico";

/** Ficha do projeto, imprimível como PDF (M15). */
export function DetalheObra() {
  const { id } = useParams<{ id: string }>();
  const obra = obterObra(id);

  if (!obra) {
    return (
      <div className={`${card} max-w-2xl p-4`}>
        <p className="font-semibold">Obra não encontrada</p>
        <Link href="/dashboard" className={`${botao.secundario} mt-3`}>
          Ir ao dashboard
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-muted">{obra.tipologia}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{obra.nome}</h1>
        </div>
        <button type="button" onClick={() => window.print()} className={`${botao.primario} no-print`}>
          Exportar PDF
        </button>
      </div>
      <FichaObra obra={obra} />
    </>
  );
}
