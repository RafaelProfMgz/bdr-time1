"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FichaObra } from "@/components/FichaObra";
import { HistoricoDaObra } from "@/components/historico/HistoricoDaObra";
import { botao, card } from "@/components/ui";
import { Printer } from "lucide-react";
import { ApiErro } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { rotas } from "@/lib/rotas";
import { obterObra } from "@/lib/servico";
import type { Obra } from "@/lib/tipos";
import { EstiloImpressao } from "./EstiloImpressao";

type Consulta = { chave: string; obra: Obra | null; erro?: string };

/** Ficha do projeto no painel lateral, imprimível como PDF (M15). */
export function DetalheObra({ id }: { id: string }) {
  const empresa = empresaAtiva(useSessao());
  const empresaId = empresa?.id;
  const chave = `${empresaId ?? ""}:${id}`;
  const [consulta, setConsulta] = useState<Consulta | null>(null);

  useEffect(() => {
    if (!empresaId) return;
    let ativo = true;
    obterObra(empresaId, id)
      .then((obra) => {
        if (ativo) setConsulta({ chave, obra });
      })
      .catch((e: unknown) => {
        if (!ativo) return;
        const ausente = e instanceof ApiErro && e.status === 404;
        setConsulta({
          chave,
          obra: null,
          erro: ausente ? undefined : e instanceof Error ? e.message : "Erro ao carregar a obra.",
        });
      });
    return () => {
      ativo = false;
    };
  }, [empresaId, id, chave]);

  const atual = consulta?.chave === chave ? consulta : null;
  if (!empresaId || !atual) {
    return (
      <p role="status" className="text-muted">
        Carregando…
      </p>
    );
  }

  const obra = atual.obra;
  if (!obra) {
    return (
      <div className={`${card} p-4`}>
        <p className="font-semibold">{atual.erro ? "Não foi possível carregar a obra" : "Obra não encontrada"}</p>
        {atual.erro ? <p className="mt-1 text-muted">{atual.erro}</p> : null}
        <Link href={rotas.obras()} scroll={false} className={`${botao.secundario} mt-3`}>
          Ver obras
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <EstiloImpressao />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">{obra.tipologia}</p>
          <h3 className="text-lg font-semibold wrap-anywhere">{obra.nome}</h3>
        </div>
        <button type="button" onClick={() => window.print()} className={`${botao.primario} no-print`}>
          <Printer aria-hidden="true" className="size-4" />
          Exportar PDF
        </button>
      </div>
      <FichaObra obra={obra} />
      <HistoricoDaObra empresa={empresaId} obraId={Number(obra.id)} />
    </div>
  );
}
