"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FichaObra } from "@/components/FichaObra";
import { HistoricoDaObra } from "@/components/historico/HistoricoDaObra";
import { botao, card } from "@/components/ui";
import { ApiErro } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { obterObra } from "@/lib/servico";
import type { Obra } from "@/lib/tipos";

type Consulta = { chave: string; obra: Obra | null; erro?: string };

/** Ficha do projeto, imprimível como PDF (M15). */
export function DetalheObra() {
  const { id } = useParams<{ id: string }>();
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
      <div className={`${card} max-w-2xl p-4`}>
        <p className="font-semibold">{atual.erro ? "Não foi possível carregar a obra" : "Obra não encontrada"}</p>
        {atual.erro ? <p className="mt-1 text-muted">{atual.erro}</p> : null}
        <Link href="/obras" className={`${botao.secundario} mt-3`}>
          Ver obras
        </Link>
      </div>
    );
  }

  return (
    <>
      <title>{`${obra.nome} | Traço`}</title>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-muted">
            <Link href="/obras" className="no-print text-primary hover:underline">
              Obras
            </Link>
            <span className="no-print"> · </span>
            {obra.tipologia}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">{obra.nome}</h1>
        </div>
        <button type="button" onClick={() => window.print()} className={`${botao.primario} no-print`}>
          Exportar PDF
        </button>
      </div>
      <FichaObra obra={obra} />
      <HistoricoDaObra empresa={empresaId} obraId={Number(obra.id)} />
    </>
  );
}
