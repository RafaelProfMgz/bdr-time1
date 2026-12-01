import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { formatarNumero } from "@/lib/formato";

// Peças visuais pequenas, seguindo DESIGN.md.

const foco = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const desabilitado = "disabled:cursor-default disabled:opacity-50";
const transicao = "transition-colors duration-150 ease-out";
const pressionar = "active:scale-[0.97] motion-reduce:active:scale-100";

export const botao = {
  primario: `inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 font-medium text-primary-foreground hover:bg-primary-hover disabled:hover:bg-primary ${transicao} ${pressionar} ${foco} ${desabilitado}`,
  secundario: `inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border-input bg-surface px-4 font-medium hover:bg-surface-muted ${transicao} ${pressionar} ${foco} ${desabilitado}`,
  fantasma: `inline-flex h-8 items-center justify-center gap-1 rounded-md px-2 font-medium text-primary hover:bg-surface-muted ${transicao} ${foco} ${desabilitado}`,
  pequeno: `inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-border-input bg-surface px-3 font-medium hover:bg-surface-muted ${transicao} ${foco} ${desabilitado}`,
};

export const campo = `rounded-md border border-border-input bg-surface px-3 ${transicao} ${foco}`;

export const card = "rounded-lg border border-border bg-surface shadow-xs";

/** Ausência explícita (DESIGN.md 2.4): nenhum valor é presumido. */
export function NaoIdentificado() {
  return (
    <span
      title="O dado não consta no documento de origem. Nenhum valor foi presumido."
      className="inline-block rounded border border-dashed border-border-input px-1.5 text-xs text-muted italic"
    >
      não identificado
    </span>
  );
}

/** Número com unidade em muted; null vira "não identificado". */
export function Valor({
  valor,
  unidade,
  casas = 2,
}: {
  valor: number | null | undefined;
  unidade?: string;
  casas?: number;
}) {
  if (valor === null || valor === undefined) return <NaoIdentificado />;
  return (
    <span className="whitespace-nowrap">
      <span className="tabular-nums">{formatarNumero(valor, casas)}</span>
      {unidade ? <span className="text-muted"> {unidade}</span> : null}
    </span>
  );
}

export function Texto({ valor }: { valor: string | null | undefined }) {
  if (!valor) return <NaoIdentificado />;
  return <>{valor}</>;
}

export const AVISO_HISTORICO =
  "Referência histórica. Não confirma aplicabilidade à nova obra; a validação é do profissional habilitado.";

/**
 * Aviso fixo (M16) nos resultados, no quadro de materiais, no dialog e no PDF.
 * `compacto` troca o bloco cheio por uma linha com ícone, para telas de detalhe.
 */
export function AvisoHistorico({ className = "", compacto = false }: { className?: string; compacto?: boolean }) {
  if (compacto) {
    return (
      <p role="note" className={`flex items-start gap-2 text-sm text-muted ${className}`}>
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary-text" />
        <span>
          <strong className="font-semibold text-foreground">Referência histórica.</strong> Não confirma
          aplicabilidade à nova obra; a validação é do profissional habilitado.
        </span>
      </p>
    );
  }
  return (
    <p
      role="note"
      className={`rounded-md border-l-4 border-primary bg-primary-soft px-3 py-2 text-foreground ${className}`}
    >
      <strong className="font-semibold">Referência histórica.</strong> Não confirma aplicabilidade à
      nova obra; a validação é do profissional habilitado.
    </p>
  );
}

export function Alerta({
  tom,
  titulo,
  children,
}: {
  tom: "warning" | "danger";
  titulo: string;
  children?: ReactNode;
}) {
  const cores =
    tom === "warning" ? "border-warning bg-warning-bg text-warning" : "border-danger bg-surface text-danger";
  return (
    <div role="alert" className={`rounded-md border-l-4 px-3 py-2 ${cores}`}>
      <p className="font-semibold">{titulo}</p>
      {children ? <div className="mt-1 text-foreground">{children}</div> : null}
    </div>
  );
}

/** Barra de similaridade com faixas do DESIGN.md (provisórias). Sempre com o número em texto. */
export function Similaridade({ valor }: { valor: number }) {
  const cor = valor >= 80 ? "bg-success" : valor >= 50 ? "bg-warning" : "bg-danger";
  const faixa = valor >= 80 ? "alta" : valor >= 50 ? "média" : "baixa";
  return (
    <div className="flex items-center gap-2" title={`Similaridade ${faixa}`}>
      <div className="h-2 w-20 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
        <div className={`h-full ${cor} transition-[width] duration-300 ease-out`} style={{ width: `${valor}%` }} />
      </div>
      <span className="font-mono text-xs tabular-nums">{valor}%</span>
      <span className="sr-only">similaridade {faixa}</span>
    </div>
  );
}

export function Fonte({
  obra,
  arquivo,
  aba,
  linha,
}: {
  obra: string;
  arquivo: string;
  aba: string;
  linha: number;
}) {
  return (
    <span className="text-xs text-muted">
      {obra} · <span className="font-mono">{arquivo}</span> · aba {aba} · linha {linha}
    </span>
  );
}

const TOM_SITUACAO: Record<string, string> = {
  rascunho: "border border-border-input bg-transparent text-foreground",
  validado: "bg-[color-mix(in_srgb,var(--foreground)_12%,var(--surface))] text-foreground",
  enviado: "bg-primary-soft text-primary",
  aprovado: "bg-success/10 text-success",
  recusado: "bg-danger/10 text-danger",
};

/** Situação do orçamento: cor e texto juntos (a cor nunca é o único sinal). */
export function SeloSituacao({ status, rotulo }: { status: string; rotulo: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${TOM_SITUACAO[status] ?? "bg-surface-muted text-foreground"}`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {rotulo}
    </span>
  );
}
