"use client";

import Link from "next/link";
import { useId } from "react";
import { Carregando } from "@/components/Carregando";
import { ErroComRetentativa } from "@/components/ErroComRetentativa";
import { Skeleton } from "@/components/shadcn/skeleton";
import { botao, card, SeloSituacao } from "@/components/ui";
import {
  rotuloStatus,
  useConsultaAcervo,
  type ObraDeReferenciaDoAcervo,
  type OrcamentoDoAcervo,
  type OrcamentosRecentes,
} from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarData, formatarMoeda } from "@/lib/formato";
import {
  obrasRecentes,
  orcamentosVisiveis,
  ultimosPorData,
  type OrcamentoVisivel,
} from "@/lib/recentes";

type EstadoSecao<T> =
  | { tipo: "carregando" }
  | { tipo: "erro"; mensagem: string; aoTentarNovamente: () => void }
  | { tipo: "pronto"; dados: readonly T[] };

type OrcamentoRecenteVisual = OrcamentoVisivel<OrcamentoDoAcervo>;

type ComeceAquiApresentacaoProps = {
  empresaNome: string;
  orcamentos: EstadoSecao<OrcamentoRecenteVisual>;
  obras: EstadoSecao<ObraDeReferenciaDoAcervo>;
};

export function ComeceAqui() {
  const empresa = empresaAtiva(useSessao());
  const consultaOrcamentos = useConsultaAcervo<OrcamentosRecentes>(
    empresa?.id,
    "/orcamentos?limite=5",
  );
  const consultaObras = useConsultaAcervo<ObraDeReferenciaDoAcervo[]>(
    empresa?.id,
    "/referencias",
  );

  if (!empresa) {
    return (
      <section aria-labelledby="comece-aqui-sem-empresa" className="flex flex-col gap-4">
        <Cabecalho tituloId="comece-aqui-sem-empresa" />
        <p className={`${card} p-5 text-muted`}>Entre numa empresa para ver o ponto de partida.</p>
      </section>
    );
  }

  const estadoOrcamentos: EstadoSecao<OrcamentoRecenteVisual> = !consultaOrcamentos
    ? { tipo: "carregando" }
    : "erro" in consultaOrcamentos
      ? {
          tipo: "erro",
          mensagem: consultaOrcamentos.erro,
          aoTentarNovamente: consultaOrcamentos.recarregar,
        }
      : {
          tipo: "pronto",
          dados: orcamentosVisiveis(
            ultimosPorData(consultaOrcamentos.dados.orcamentos, 5),
            consultaOrcamentos.dados.pode_ver_precos,
          ),
        };

  const estadoObras: EstadoSecao<ObraDeReferenciaDoAcervo> = !consultaObras
    ? { tipo: "carregando" }
    : "erro" in consultaObras
      ? {
          tipo: "erro",
          mensagem: consultaObras.erro,
          aoTentarNovamente: consultaObras.recarregar,
        }
      : {
          tipo: "pronto",
          dados: obrasRecentes(consultaObras.dados, 3),
        };

  return (
    <ComeceAquiApresentacao
      empresaNome={empresa.nome}
      orcamentos={estadoOrcamentos}
      obras={estadoObras}
    />
  );
}

export function ComeceAquiApresentacao({
  empresaNome,
  orcamentos,
  obras,
}: ComeceAquiApresentacaoProps) {
  const tituloId = useId();
  const orcamentosId = useId();
  const obrasId = useId();

  return (
    <section aria-labelledby={tituloId} className="flex flex-col gap-5">
      <Cabecalho tituloId={tituloId} empresaNome={empresaNome} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]">
        <section aria-labelledby={orcamentosId} className={`${card} flex min-w-0 flex-col overflow-hidden`}>
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <h2 id={orcamentosId} className="text-lg font-semibold">Últimos orçamentos</h2>
            <Link href="/orcamentos" className={botao.fantasma}>Ver todos</Link>
          </div>
          <ConteudoOrcamentos estado={orcamentos} />
        </section>

        <section aria-labelledby={obrasId} className={`${card} flex min-w-0 flex-col overflow-hidden`}>
          <div className="border-b border-border px-5 py-4">
            <h2 id={obrasId} className="text-lg font-semibold">Obras recentes</h2>
          </div>
          <ConteudoObras estado={obras} />
        </section>
      </div>
    </section>
  );
}

function Cabecalho({
  tituloId,
  empresaNome,
}: {
  tituloId: string;
  empresaNome?: string;
}) {
  return (
    <div className={`${card} flex flex-col items-start justify-between gap-5 p-6 sm:flex-row sm:items-center`}>
      <div>
        <p className="text-xs font-medium tracking-wide text-primary uppercase">Seu ponto de partida</p>
        <h1 id={tituloId} className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Comece aqui</h1>
        <p className="mt-1 text-muted">
          {empresaNome
            ? <>Continue o trabalho de <strong className="font-medium text-foreground">{empresaNome}</strong>.</>
            : "Planeje um orçamento a partir do histórico da empresa."}
        </p>
      </div>
      <Link href="/projetar" className={botao.primario}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Planejar orçamento
      </Link>
    </div>
  );
}

function ConteudoOrcamentos({ estado }: { estado: EstadoSecao<OrcamentoRecenteVisual> }) {
  if (estado.tipo === "carregando") return <CarregamentoOrcamentos />;
  if (estado.tipo === "erro") {
    return (
      <div className="p-5">
        <ErroComRetentativa
          titulo="Orçamentos indisponíveis"
          mensagem={estado.mensagem}
          aoTentarNovamente={estado.aoTentarNovamente}
        />
      </div>
    );
  }
  if (estado.dados.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-start justify-center gap-3 p-5">
        <div>
          <p className="font-semibold">Nenhum orçamento ainda</p>
          <p className="mt-1 max-w-prose text-sm text-muted">
            Descreva o pedido para encontrar obras semelhantes e montar a primeira sugestão.
          </p>
        </div>
        <Link href="/projetar" className={botao.primario}>Planejar o primeiro orçamento</Link>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {estado.dados.map((orcamento) => (
        <li key={orcamento.id} className="relative flex flex-col gap-2 px-5 py-4 focus-within:bg-surface-muted hover:bg-surface-muted">
          <div className="flex items-start justify-between gap-3">
            <Link
              href={`/orcamentos/${orcamento.id}`}
              className="font-medium text-primary after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
            >
              {orcamento.titulo}
            </Link>
            <SeloSituacao status={orcamento.status} rotulo={rotuloStatus(orcamento.status)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
            <span className="font-mono">{orcamento.codigo}</span>
            <DataOrcamento valor={orcamento.criado_em} />
          </div>
          {"total" in orcamento ? (
            <p className="text-right text-sm font-medium tabular-nums">
              {orcamento.total === null
                ? <span className="text-xs font-normal text-muted">custo incompleto</span>
                : formatarMoeda(Number(orcamento.total))}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function ConteudoObras({ estado }: { estado: EstadoSecao<ObraDeReferenciaDoAcervo> }) {
  if (estado.tipo === "carregando") return <CarregamentoObras />;
  if (estado.tipo === "erro") {
    return (
      <div className="p-5">
        <ErroComRetentativa
          titulo="Obras indisponíveis"
          mensagem={estado.mensagem}
          aoTentarNovamente={estado.aoTentarNovamente}
        />
      </div>
    );
  }
  if (estado.dados.length === 0) {
    return <p className="p-5 text-sm text-muted">Nenhuma obra cadastrada nesta empresa.</p>;
  }

  return (
    <ul className="divide-y divide-border">
      {estado.dados.map((obra) => (
        <li key={obra.id} className="relative px-5 py-4 focus-within:bg-surface-muted hover:bg-surface-muted">
          <Link
            href={`/obras/${obra.id}`}
            className="font-medium text-primary after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
          >
            {obra.nome}
          </Link>
          <p className="mt-1 text-xs text-muted">
            {obra.tipologia} · {anoParaTexto(obra.ano)} · {rotuloStatus(obra.status)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function DataOrcamento({ valor }: { valor: string }) {
  if (!Number.isFinite(Date.parse(valor))) {
    return <span>data não identificada</span>;
  }
  return <time dateTime={valor}>{formatarData(valor)}</time>;
}

function anoParaTexto(ano: number | null): string {
  return Number.isInteger(ano) && Number(ano) > 0 ? String(ano) : "ano não identificado";
}

function CarregamentoOrcamentos() {
  return (
    <Carregando rotulo="Carregando últimos orçamentos…">
      <ul className="divide-y divide-border">
        {Array.from({ length: 3 }, (_, indice) => (
          <li key={indice} className="space-y-3 px-5 py-4">
            <div className="flex justify-between gap-3">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="flex justify-between gap-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-28" />
            </div>
          </li>
        ))}
      </ul>
    </Carregando>
  );
}

function CarregamentoObras() {
  return (
    <Carregando rotulo="Carregando obras recentes…">
      <ul className="divide-y divide-border">
        {Array.from({ length: 3 }, (_, indice) => (
          <li key={indice} className="space-y-3 px-5 py-4">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-3 w-full" />
          </li>
        ))}
      </ul>
    </Carregando>
  );
}
