"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { FichaObra } from "@/components/FichaObra";
import { Alerta, botao } from "@/components/ui";
import { useConsultaAcervo, type FichaDaObra } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";

export function DetalheObra() {
  const { id } = useParams<{ id: string }>();
  const empresa = empresaAtiva(useSessao());
  const [pagina, setPagina] = useState({ id, offset: 0 });
  const offset = pagina.id === id ? pagina.offset : 0;
  const consulta = useConsultaAcervo<FichaDaObra>(empresa?.id, `/obras/${encodeURIComponent(id)}?offset=${offset}`);

  if (!empresa) return <Link href="/projetar" className={botao.secundario}>Criar empresa</Link>;
  if (!consulta) return <p role="status" className="text-muted">Carregando obra…</p>;
  if ("erro" in consulta) {
    return (
      <Alerta tom="danger" titulo={consulta.ausente ? "Obra não encontrada" : "Erro ao consultar a obra"}>
        <p>{consulta.erro}</p>
        <Link href="/dashboard" className="font-medium underline">Voltar ao dashboard</Link>
      </Alerta>
    );
  }

  const obra = consulta.dados;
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
      {offset > 0 || obra.proximo_offset !== null ? (
        <div className="no-print flex gap-2">
          {offset > 0 ? (
            <button type="button" className={botao.secundario}
              onClick={() => setPagina({ id, offset: Math.max(0, offset - 50) })}>
              Itens anteriores
            </button>
          ) : null}
          {obra.proximo_offset !== null ? (
            <button type="button" className={botao.secundario}
              onClick={() => setPagina({ id, offset: obra.proximo_offset ?? 0 })}>
              Próximos itens
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
