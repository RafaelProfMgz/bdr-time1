import type { ReactNode } from "react";
import { NaoIdentificado } from "@/components/ui";
import { formatarMoeda, formatarNumero } from "@/lib/formato";
import { num, type Origem, type OrigemDaImportacao, type StatusRevisao } from "@/lib/historico";

const TOM_REVISAO: Record<StatusRevisao, string> = {
  pendente: "border border-dashed border-warning text-warning",
  aprovado: "border border-success/40 bg-surface text-success",
  corrigido: "border border-success/40 bg-surface text-success",
  rejeitado: "border border-danger/40 bg-surface text-danger",
};

const ROTULO_REVISAO: Record<StatusRevisao, string> = {
  pendente: "pendente de revisão",
  aprovado: "aprovado",
  corrigido: "corrigido",
  rejeitado: "rejeitado",
};

/** Status da revisão humana: cor e texto juntos. Pendente ainda não entra no Planejar. */
export function SeloRevisao({ status }: { status: StatusRevisao | null }) {
  if (!status) return null;
  return (
    <span
      title={status === "pendente" ? "Importado da planilha e ainda não revisado. Não entra no Planejar." : undefined}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TOM_REVISAO[status]}`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {ROTULO_REVISAO[status]}
    </span>
  );
}

/** Origem de um valor: arquivo, aba, linha (e coluna). */
export function OrigemValor({ origem }: { origem: Origem }) {
  return (
    <span className="text-xs text-muted">
      <span className="font-mono">{origem.nome_arquivo}</span> · aba {origem.aba} · linha {origem.linha}
      {origem.coluna ? ` · coluna ${origem.coluna}` : null}
    </span>
  );
}

/** Origem de um preço que entrou pela importação da tabela de preços. */
export function OrigemImportada({ origem }: { origem: OrigemDaImportacao }) {
  return (
    <span className="text-xs text-muted">
      <span className="font-mono">{origem.nome_arquivo}</span>
      {origem.aba ? ` · aba ${origem.aba}` : null} · linha {origem.linha} · importado
    </span>
  );
}

/** Número vindo da API como texto; nulo vira "não identificado". */
export function Numero({ valor, casas = 2, unidade }: { valor: string | null; casas?: number; unidade?: string }) {
  const n = num(valor);
  if (n === null) return <NaoIdentificado />;
  return (
    <span className="whitespace-nowrap tabular-nums">
      {formatarNumero(n, casas)}
      {unidade ? <span className="text-muted"> {unidade}</span> : null}
    </span>
  );
}

export function Moeda({ valor }: { valor: string | null }) {
  const n = num(valor);
  if (n === null) return <NaoIdentificado />;
  return <span className="whitespace-nowrap tabular-nums">{formatarMoeda(n)}</span>;
}

/** Casas decimais pela grandeza: inteiros sem casas, frações pequenas com mais precisão. */
export function casasPara(valor: string | null): number {
  const n = num(valor);
  if (n === null || Number.isInteger(n)) return 0;
  return Math.abs(n) < 1 ? 4 : 2;
}

export function Cabecalho({ titulo, descricao, acoes }: { titulo: string; descricao?: ReactNode; acoes?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{titulo}</h1>
        {descricao ? <p className="mt-1 max-w-3xl text-muted">{descricao}</p> : null}
      </div>
      {acoes}
    </header>
  );
}

export function Carregando({ rotulo }: { rotulo: string }) {
  return (
    <p role="status" className="text-muted">
      {rotulo}
    </p>
  );
}

/** Aviso de que os dados vieram das planilhas e aguardam revisão humana. */
export function AvisoPendentes({ quantidade }: { quantidade: number }) {
  if (!quantidade) return null;
  return (
    <p role="note" className="rounded-lg border-l-4 border-warning bg-warning-bg px-4 py-3 text-sm text-foreground">
      <strong className="font-semibold">{quantidade} {quantidade === 1 ? "registro pendente" : "registros pendentes"} de revisão.</strong>{" "}
      Vieram das planilhas da empresa com a origem de cada valor e só entram no Planejar depois de revisados.
    </p>
  );
}
