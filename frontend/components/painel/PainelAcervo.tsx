"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Alerta, botao, NaoIdentificado } from "@/components/ui";
import { rotuloStatus, useConsultaAcervo, type Contagem, type PainelDoAcervo, type VolumeInformado } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarMoeda, formatarNumero } from "@/lib/formato";

const fmt = (n: number) => formatarNumero(n, 0);
const pct = (n: number) => `${formatarNumero(n * 100, 1)}%`;
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)" } };
const eixo = { stroke: "var(--muted)", fontSize: 12 };

const COR_STATUS: Record<string, string> = {
  aprovado: "var(--chart-2)",
  recusado: "var(--chart-1)",
  enviado: "var(--chart-3)",
  validado: "var(--chart-4)",
  rascunho: "var(--chart-5)",
};

/** Aprovados ÷ (aprovados + recusados). Sem orçamento decidido, não há taxa a mostrar. */
function taxa(aprovados: number, recusados: number): number | null {
  return aprovados + recusados ? aprovados / (aprovados + recusados) : null;
}

function contar(lista: Contagem[], status: string) {
  return lista.find((item) => item.nome === status)?.total ?? 0;
}

export function PainelAcervo() {
  const empresa = empresaAtiva(useSessao());
  const anoSolicitado = Number(useSearchParams().get("ano"));
  const ano = Number.isInteger(anoSolicitado) && anoSolicitado >= 1900 && anoSolicitado <= 2100 ? anoSolicitado : undefined;
  const consulta = useConsultaAcervo<PainelDoAcervo>(empresa?.id, ano ? `/painel?ano=${ano}` : "/painel");

  if (!empresa) {
    return (
      <Moldura>
        <p className="text-muted">Crie uma empresa para consultar o acervo.</p>
        <Link href="/projetar" className={`${botao.primario} self-start`}>Criar empresa</Link>
      </Moldura>
    );
  }
  if (!consulta) {
    return <Moldura><p role="status" className="text-muted">Carregando painel…</p></Moldura>;
  }
  if ("erro" in consulta) {
    return <Moldura><Alerta tom="danger" titulo="Painel indisponível">{consulta.erro}</Alerta></Moldura>;
  }

  const { obras, orcamentos, anos, itens_revisados: itensRevisados } = consulta.dados;
  const aprovados = orcamentos ? contar(orcamentos.por_status, "aprovado") : 0;
  const recusados = orcamentos ? contar(orcamentos.por_status, "recusado") : 0;
  const abertos = orcamentos ? orcamentos.total - aprovados - recusados : 0;
  const conversao = taxa(aprovados, recusados);
  const porAno = (orcamentos?.por_ano ?? []).map((linha) => {
    const t = taxa(linha.aprovados, linha.recusados);
    return { ano: String(linha.ano), orcamentos: linha.total, aprovacao: t === null ? null : Math.round(t * 1000) / 10 };
  });
  const situacoes = (orcamentos?.por_status ?? []).map((s) => ({ ...s, rotulo: rotuloStatus(s.nome), cor: COR_STATUS[s.nome] ?? "var(--chart-4)" }));

  return (
    <Moldura
      subtitulo={`${fmt(obras.total)} ${obras.total === 1 ? "obra" : "obras"} no acervo ${ano ? `em ${ano}` : anos.length ? `de ${anos[0]} a ${anos[anos.length - 1]}` : ""}`}
      filtro={anos.length ? (
        <nav className="flex flex-wrap gap-2" aria-label="Filtrar por ano">
          <AnoLink ativo={!ano} rotulo="Todos" />
          {anos.map((a) => <AnoLink key={a} ano={a} ativo={ano === a} rotulo={String(a)} />)}
        </nav>
      ) : null}
    >
      <section className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
        <Kpi titulo="Obras no acervo" valor={fmt(obras.total)} sub={`${fmt(obras.por_tipologia.length)} tipologias`} />
        <Kpi titulo="Itens revisados" valor={fmt(itensRevisados)} sub="consultáveis no Planejar" href="/projetar" />
        {orcamentos ? (
          <>
            <Kpi titulo="Orçamentos" valor={fmt(orcamentos.total)} sub={`${fmt(abertos)} ainda em aberto`} href="/orcamentos" />
            <Kpi titulo="Taxa de aprovação" valor={conversao === null ? null : pct(conversao)} sub="aprovados ÷ (aprovados + recusados)" destaque />
          </>
        ) : null}
      </section>

      {orcamentos ? (
        <section className="grid gap-4 lg:grid-cols-3">
          <Painel titulo="Orçamentos e aprovação por ano" className="lg:col-span-2">
            {porAno.length ? (
              <>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={porAno}>
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="ano" {...eixo} />
                    <YAxis {...eixo} allowDecimals={false} />
                    <Tooltip {...tip} cursor={{ fill: "var(--surface-muted)" }} />
                    <Bar dataKey="orcamentos" name="Orçamentos" radius={[4, 4, 0, 0]}>
                      {porAno.map((x) => <Cell key={x.ano} fill={ano && String(ano) !== x.ano ? "var(--surface-muted)" : "var(--chart-1)"} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                <ResponsiveContainer width="100%" height={110}>
                  <LineChart data={porAno}>
                    <XAxis dataKey="ano" hide />
                    <YAxis {...eixo} unit="%" width={45} />
                    <Tooltip {...tip} formatter={(v) => [v === null ? "não identificado" : `${String(v)}%`, "Aprovação"]} />
                    <Line dataKey="aprovacao" name="Aprovação" stroke="var(--chart-2)" strokeWidth={2.5} dot={{ r: 4 }} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </>
            ) : <Vazio>Nenhum orçamento cadastrado.</Vazio>}
          </Painel>

          <Painel titulo="Situação dos orçamentos">
            {situacoes.length ? (
              <>
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={situacoes} dataKey="total" nameKey="rotulo" innerRadius={60} outerRadius={95} paddingAngle={2} stroke="none">
                      {situacoes.map((x) => <Cell key={x.nome} fill={x.cor} />)}
                    </Pie>
                    <Tooltip {...tip} />
                  </PieChart>
                </ResponsiveContainer>
                <ul className="space-y-2 text-sm">
                  {situacoes.map((x) => (
                    <li key={x.nome} className="flex items-center justify-between">
                      <span className="flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-sm" style={{ background: x.cor }} />{x.rotulo}</span>
                      <span className="font-mono tabular-nums">{fmt(x.total)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : <Vazio>Nenhum orçamento {ano ? `em ${ano}` : "cadastrado"}.</Vazio>}
          </Painel>
        </section>
      ) : null}

      <section className="grid gap-4 lg:grid-cols-3">
        <Painel titulo="Obras por estado">
          {obras.por_uf.length ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={obras.por_uf} layout="vertical" margin={{ left: 0 }}>
                <XAxis type="number" {...eixo} allowDecimals={false} />
                <YAxis type="category" dataKey="nome" {...eixo} width={90} />
                <Tooltip {...tip} cursor={{ fill: "var(--surface-muted)" }} />
                <Bar dataKey="total" name="Obras" fill="var(--chart-3)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Vazio>Nenhuma obra {ano ? `em ${ano}` : "cadastrada"}.</Vazio>}
        </Painel>
        <Painel titulo="Obras por tipologia">
          <Barras linhas={obras.por_tipologia} total={obras.total} vazio="Nenhuma obra cadastrada." />
        </Painel>
        <Painel titulo="Volume do acervo">
          <div className="grid gap-4 pt-2">
            <Mini rotulo="Área construída das obras" volume={obras.area} formatar={(v) => `${formatarNumero(v, 2)} m²`} referencia={`${fmt(obras.total)} obras`} />
            {orcamentos?.valor_aprovado ? (
              <Mini rotulo="Valor dos orçamentos aprovados" volume={orcamentos.valor_aprovado} formatar={formatarMoeda} referencia={`${fmt(aprovados)} aprovados`} />
            ) : null}
          </div>
        </Painel>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Painel titulo="Situação das obras">
          <Barras linhas={obras.por_status.map((s) => ({ ...s, nome: rotuloStatus(s.nome) }))} total={obras.total} vazio="Nenhuma obra cadastrada." />
        </Painel>
      </section>

      <footer className="pt-4 text-xs text-muted">
        Fonte: banco do Traço, empresa {empresa.nome}. Itens revisados contam só linhas aprovadas ou corrigidas de documentos vigentes.
      </footer>
    </Moldura>
  );
}

function Moldura({ children, subtitulo, filtro }: { children: ReactNode; subtitulo?: string; filtro?: ReactNode }) {
  return (
    <div data-painel className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <header className="flex flex-col gap-4 border-b border-border pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-mono text-xs tracking-[0.3em] text-[var(--primary-text)] uppercase">Acervo da empresa</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Painel de Orçamentos</h1>
            {subtitulo ? <p className="mt-1 text-sm text-muted">{subtitulo}</p> : null}
          </div>
          {filtro}
        </header>
        {children}
      </div>
    </div>
  );
}

function AnoLink({ ano, ativo, rotulo }: { ano?: number; ativo: boolean; rotulo: string }) {
  return (
    <Link href={ano ? `/dashboard?ano=${ano}` : "/dashboard"} scroll={false} aria-current={ativo ? "page" : undefined}
      className={`rounded-md border px-3 py-1.5 font-mono text-sm transition-colors ${ativo ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted hover:text-foreground"}`}>
      {rotulo}
    </Link>
  );
}

function Kpi({ titulo, valor, sub, destaque, href }: { titulo: string; valor: string | null; sub: string; destaque?: boolean; href?: string }) {
  const numero = valor === null ? <NaoIdentificado /> : valor;
  return (
    <div className={`rounded-xl border p-5 ${destaque ? "border-primary/50 bg-primary/10" : "border-border bg-surface"}`}>
      <p className="text-xs tracking-wider text-muted uppercase">{titulo}</p>
      {href && valor !== null ? (
        <Link href={href} className="mt-2 block font-mono text-3xl font-semibold text-[var(--primary-text)] underline-offset-4 hover:underline" aria-label={`Ver ${titulo.toLowerCase()}`}>
          {numero}
        </Link>
      ) : (
        <p className={`mt-2 font-mono text-3xl font-semibold ${destaque ? "text-primary" : ""}`}>{numero}</p>
      )}
      <p className="mt-1 text-xs text-muted">{sub}</p>
    </div>
  );
}

function Painel({ titulo, children, className = "" }: { titulo: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-border bg-surface p-5 ${className}`}>
      <h2 className="mb-4 text-sm font-medium tracking-wider text-muted uppercase">{titulo}</h2>
      {children}
    </section>
  );
}

function Barras({ linhas, total, vazio }: { linhas: Contagem[]; total: number; vazio: string }) {
  if (!linhas.length) return <Vazio>{vazio}</Vazio>;
  return (
    <ul className="space-y-4 pt-2">
      {linhas.map((linha) => (
        <li key={linha.nome}>
          <div className="mb-1 flex items-center justify-between gap-2 text-sm">
            <span className="truncate" title={linha.nome}>{linha.nome}</span>
            <span className="font-mono tabular-nums">{fmt(linha.total)}</span>
          </div>
          <div className="h-2 rounded-full bg-surface-muted">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${total ? (linha.total / total) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Mini({ rotulo, volume, formatar, referencia }: { rotulo: string; volume: VolumeInformado; formatar: (valor: number) => string; referencia: string }) {
  return (
    <div className="rounded-lg bg-surface-muted/50 p-4">
      <p className="text-xs text-muted">{rotulo}</p>
      <p className="font-mono text-2xl font-semibold">{volume.total === null ? <NaoIdentificado /> : formatar(Number(volume.total))}</p>
      <p className="mt-1 text-xs text-muted">{fmt(volume.informadas)} de {referencia} com o dado informado</p>
    </div>
  );
}

function Vazio({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted">{children}</p>;
}
