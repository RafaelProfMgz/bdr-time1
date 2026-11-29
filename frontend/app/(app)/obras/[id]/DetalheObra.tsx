"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Carregando } from "@/components/Carregando";
import { ErroComRetentativa } from "@/components/ErroComRetentativa";
import { FichaObra } from "@/components/FichaObra";
import { Skeleton } from "@/components/shadcn/skeleton";
import { botao, card } from "@/components/ui";
import { ApiErro } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import {
  respostaPertenceAConsultaAtual,
  type IdentidadeConsulta,
} from "@/lib/estado-consulta";
import { obterObra } from "@/lib/servico";
import type { Obra } from "@/lib/tipos";

type Consulta =
  | { identidade: IdentidadeConsulta; obra: Obra }
  | { identidade: IdentidadeConsulta; obra: null; erro: string; ausente: boolean };

/** Ficha do projeto, imprimível como PDF (M15). */
export function DetalheObra() {
  const { id } = useParams<{ id: string }>();
  const empresa = empresaAtiva(useSessao());
  const empresaId = empresa?.id;
  const chave = `${empresaId ?? ""}:${id}`;
  const contadorVersao = useRef(0);
  const execucaoAtual = useRef<IdentidadeConsulta>({ chave, versao: 0 });
  const [versao, setVersao] = useState(0);
  const [consulta, setConsulta] = useState<Consulta | null>(null);

  const recarregar = useCallback(() => {
    const proximaVersao = contadorVersao.current + 1;
    contadorVersao.current = proximaVersao;
    execucaoAtual.current = { chave, versao: proximaVersao };
    setConsulta(null);
    setVersao(proximaVersao);
  }, [chave]);

  useEffect(() => {
    const identidade = { chave, versao };
    execucaoAtual.current = identidade;
    if (!empresaId) return;

    const abortar = new AbortController();
    obterObra(empresaId, id, abortar.signal)
      .then((obra) => {
        if (
          abortar.signal.aborted
          || !respostaPertenceAConsultaAtual(identidade, execucaoAtual.current)
        ) return;
        setConsulta({ identidade, obra });
      })
      .catch((causa: unknown) => {
        if (
          abortar.signal.aborted
          || !respostaPertenceAConsultaAtual(identidade, execucaoAtual.current)
        ) return;
        const ausente = causa instanceof ApiErro && causa.status === 404;
        setConsulta({
          identidade,
          obra: null,
          erro: causa instanceof Error ? causa.message : "Erro ao carregar a obra.",
          ausente,
        });
      });

    return () => abortar.abort();
  }, [chave, empresaId, id, versao]);

  const identidadeRenderizada = { chave, versao };
  const atual = consulta
    && respostaPertenceAConsultaAtual(consulta.identidade, identidadeRenderizada)
    ? consulta
    : null;

  if (!empresaId || !atual) return <CarregandoDetalheObra />;

  if (!atual.obra) {
    return (
      <ErroComRetentativa
        titulo={atual.ausente ? "Obra não encontrada" : "Não foi possível carregar a obra"}
        mensagem={atual.erro}
        aoTentarNovamente={recarregar}
      />
    );
  }

  const obra = atual.obra;
  return (
    <>
      <title>{`${obra.nome} | Traço`}</title>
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

export function CarregandoDetalheObra() {
  return (
    <Carregando rotulo="Carregando obra…" className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4">
        <div className="flex-1 space-y-3">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-9 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-32" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, bloco) => (
          <section key={bloco} className={`${card} space-y-3 p-4`}>
            <Skeleton className="h-5 w-36" />
            {Array.from({ length: 4 }, (_, linha) => (
              <div key={linha} className="grid grid-cols-2 gap-3">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-full" />
              </div>
            ))}
          </section>
        ))}
      </div>
    </Carregando>
  );
}
