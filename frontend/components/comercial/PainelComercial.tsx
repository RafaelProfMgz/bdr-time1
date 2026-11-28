"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { taxaConversao, prazoMedioDias, contarPor, conversaoPor, volumeInformado, GANHAS, PERDIDAS, ABERTAS } from "@/lib/comercial/metrics";
import { propostas, filtrarPropostas, type FiltroPropostas } from "@/lib/comercial/proposal-details";
import { ProposalList } from "./ProposalList";
import { Button } from "./Button";

const ANOS = [...new Set(propostas.map((p) => p.ano))].sort();

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
const pct = (n: number) => `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)" } };
const axis = { stroke: "var(--muted)", fontSize: 12 };

export function PainelComercial() {
  const searchParams = useSearchParams();
  const anoSolicitado = Number(searchParams.get("ano"));
  const ano = ANOS.includes(anoSolicitado) ? anoSolicitado : undefined;
  const [consulta, setConsulta] = useState<{ titulo: string; filtro: FiltroPropostas } | null>(null);
  const lista = useMemo(() => (ano ? propostas.filter((p) => p.ano === ano) : propostas), [ano]);
  const abrirGrupo = (campo: NonNullable<FiltroPropostas["campo"]>, nome: string, ganhas = false) => {
    setConsulta({ titulo: `${ganhas ? "Propostas ganhas" : "Propostas"} — ${nome}`, filtro: { campo, nome, ...(ganhas ? { resultado: "Ganhas" as const } : {}) } });
  };
  const abrirResultado = (nome: string) => {
    if (nome === "Ganhas" || nome === "Perdidas" || nome === "Em aberto") {
      setConsulta({ titulo: `Propostas — ${nome}`, filtro: { resultado: nome } });
    }
  };

  const d = useMemo(() => {
    const ganhas = lista.filter((p) => GANHAS.includes(p.status));
    const statusCor: Record<string, string> = { Ganhas: "var(--chart-2)", Perdidas: "var(--chart-1)", "Em aberto": "var(--chart-3)" };
    return {
      total: lista.length,
      ganhas: ganhas.length,
      abertas: lista.filter((p) => ABERTAS.includes(p.status)).length,
      conv: taxaConversao(lista),
      prazo: prazoMedioDias(lista),
      clientes: new Set(lista.map((p) => p.cliente)).size,
      area: volumeInformado(ganhas, "area"),
      concreto: volumeInformado(ganhas, "concreto"),
      aco: volumeInformado(ganhas, "aco"),
      funil: [
        { nome: "Ganhas", total: ganhas.length },
        { nome: "Perdidas", total: lista.filter((p) => PERDIDAS.includes(p.status)).length },
        { nome: "Em aberto", total: lista.filter((p) => ABERTAS.includes(p.status)).length },
      ].map((x) => ({ ...x, cor: statusCor[x.nome] ?? "var(--chart-3)" })),
      porAno: ANOS.map((a) => {
        const ps = propostas.filter((p) => p.ano === a);
        return { ano: String(a), propostas: ps.length, conversao: Math.round(taxaConversao(ps) * 1000) / 10 };
      }),
      segmentos: conversaoPor(lista, (p) => p.segmento, 6),
      categorias: conversaoPor(lista, (p) => p.categoria, 6),
      tipos: contarPor(lista, (p) => p.tipo, 5),
      estados: contarPor(lista, (p) => p.estado, 8),
      clientesTop: conversaoPor(lista, (p) => p.cliente, 10),
      orc: conversaoPor(lista.filter((p) => p.orcamentista !== "Outros"), (p) => p.orcamentista, 8),
    };
  }, [lista]);

  return (
    <div data-painel-comercial className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col gap-4 border-b border-border pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-[var(--primary-text)]">Gestão Comercial</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Painel de Orçamentos</h1>
            <p className="mt-1 text-sm text-muted">{fmt(d.total)} propostas {ano ? `em ${ano}` : `de ${ANOS[0]} a ${ANOS[ANOS.length - 1]}`}</p>
          </div>
          <nav className="flex flex-wrap gap-2" aria-label="Filtrar por ano">
            <AnoLink ativo={!ano} label="Todos" />
            {ANOS.map((a) => <AnoLink key={a} ano={a} ativo={ano === a} label={String(a)} />)}
          </nav>
        </header>

        <section className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
          <Kpi titulo="Propostas" valor={fmt(d.total)} sub={`${fmt(d.clientes)} clientes diferentes`} onVer={() => setConsulta({ titulo: "Todas as propostas", filtro: {} })} />
          <Kpi titulo="Taxa de conversão" valor={pct(d.conv)} sub="ganhas ÷ (ganhas + perdidas)" destaque />
          <Kpi titulo="Propostas ganhas" valor={fmt(d.ganhas)} sub={`${fmt(d.abertas)} ainda em aberto`} onVer={() => abrirResultado("Ganhas")} />
          <Kpi titulo="Prazo médio de entrega" valor={`${fmt(d.prazo)} dias`} sub="da solicitação à entrega" />
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <Painel2 titulo="Propostas e conversão por ano" className="lg:col-span-2">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={d.porAno}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="ano" {...axis} />
                <YAxis {...axis} />
                <Tooltip {...tip} cursor={{ fill: "var(--surface-muted)" }} />
                <Bar dataKey="propostas" name="Propostas" radius={[4, 4, 0, 0]}>
                  {d.porAno.map((x) => <Cell key={x.ano} fill={ano && String(ano) !== x.ano ? "var(--surface-muted)" : "var(--chart-1)"} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <ResponsiveContainer width="100%" height={110}>
              <LineChart data={d.porAno}>
                <XAxis dataKey="ano" hide />
                <YAxis {...axis} unit="%" width={45} />
                <Tooltip {...tip} formatter={(v) => [`${String(v)}%`, "Conversão"]} />
                <Line dataKey="conversao" stroke="var(--chart-2)" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </Painel2>

          <Painel2 titulo="Resultado das propostas">
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={d.funil} dataKey="total" nameKey="nome" innerRadius={60} outerRadius={95} paddingAngle={2} stroke="none" onClick={(x) => abrirResultado(String(x.nome))} className="cursor-pointer">
                  {d.funil.map((x) => <Cell key={x.nome} fill={x.cor} />)}
                </Pie>
                <Tooltip {...tip} />
              </PieChart>
            </ResponsiveContainer>
            <ul className="space-y-2 text-sm">
              {d.funil.map((x) => (
                <li key={x.nome} className="flex items-center justify-between">
                  <span className="flex items-center gap-2"><span className="size-3 rounded-sm" style={{ background: x.cor }} />{x.nome}</span>
                  <Contagem total={x.total} label={`Ver propostas ${x.nome.toLowerCase()}`} onClick={() => abrirResultado(x.nome)} />
                </li>
              ))}
            </ul>
          </Painel2>
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <Painel2 titulo="Conversão por segmento"><TabelaConv linhas={d.segmentos} onVer={(nome, ganhas) => abrirGrupo("segmento", nome, ganhas)} /></Painel2>
          <Painel2 titulo="Conversão por categoria"><TabelaConv linhas={d.categorias} onVer={(nome, ganhas) => abrirGrupo("categoria", nome, ganhas)} /></Painel2>
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <Painel2 titulo="Propostas por estado">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={d.estados} layout="vertical" margin={{ left: 0 }}>
                <XAxis type="number" {...axis} />
                <YAxis type="category" dataKey="nome" {...axis} width={40} />
                <Tooltip {...tip} cursor={{ fill: "var(--surface-muted)" }} />
                <Bar dataKey="total" name="Propostas" fill="var(--chart-3)" radius={[0, 4, 4, 0]} className="cursor-pointer" onClick={(x) => abrirGrupo("estado", String(x.nome))} />
              </BarChart>
            </ResponsiveContainer>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {d.estados.map((e) => <Button key={e.nome} variant="link" size="sm" className="h-auto px-0" onClick={() => abrirGrupo("estado", e.nome)} aria-label={`Ver propostas — ${e.nome}`}>{e.nome} · {fmt(e.total)}</Button>)}
            </div>
          </Painel2>
          <Painel2 titulo="Tipo de proposta">
            <ul className="space-y-4 pt-2">
              {d.tipos.map((t) => (
                <li key={t.nome}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm"><span>{t.nome}</span><Contagem total={t.total} label={`Ver propostas — ${t.nome}`} onClick={() => abrirGrupo("tipo", t.nome)} /></div>
                  <div className="h-2 rounded-full bg-surface-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${d.total ? (t.total / d.total) * 100 : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          </Painel2>
          <Painel2 titulo="Volume das obras ganhas">
            <div className="grid gap-4 pt-2">
              <Mini rotulo="Área construída" volume={d.area} unidade="m²" propostas={d.ganhas} />
              <Mini rotulo="Concreto" volume={d.concreto} unidade="m³" propostas={d.ganhas} />
              <Mini rotulo="Aço civil" volume={d.aco} unidade="t" propostas={d.ganhas} divisor={1000} />
            </div>
          </Painel2>
        </section>

        <section className="grid gap-4 lg:grid-cols-2">
          <Painel2 titulo="Principais clientes"><TabelaConv linhas={d.clientesTop} onVer={(nome, ganhas) => abrirGrupo("cliente", nome, ganhas)} /></Painel2>
          <Painel2 titulo="Desempenho por orçamentista"><TabelaConv linhas={d.orc} onVer={(nome, ganhas) => abrirGrupo("orcamentista", nome, ganhas)} /></Painel2>
        </section>

        <footer className="pt-4 text-xs text-muted">Fonte: planilha Gestão Comercial, aba Controle Orçamentos. Valores de venda e custo estão vazios na planilha e não entram no painel.</footer>
      </div>
      {consulta && <ProposalList key={`${ano ?? "todos"}-${consulta.titulo}`} titulo={consulta.titulo} lista={filtrarPropostas(lista, consulta.filtro)} ano={ano} onClose={() => setConsulta(null)} />}
    </div>
  );
}

function AnoLink({ ano, ativo, label }: { ano?: number; ativo: boolean; label: string }) {
  return (
    <Link href={ano ? `/dashboard?ano=${ano}` : "/dashboard"} scroll={false} aria-current={ativo ? "page" : undefined}
      className={`rounded-md border px-3 py-1.5 font-mono text-sm transition-colors ${ativo ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted hover:text-foreground"}`}>
      {label}
    </Link>
  );
}

function Kpi({ titulo, valor, sub, destaque, onVer }: { titulo: string; valor: string; sub: string; destaque?: boolean; onVer?: () => void }) {
  return (
    <div className={`rounded-xl border p-5 ${destaque ? "border-primary/50 bg-primary/10" : "border-border bg-surface"}`}>
      <p className="text-xs uppercase tracking-wider text-muted">{titulo}</p>
      {onVer ? <Button variant="link" className="mt-2 h-auto p-0 font-mono text-3xl font-semibold" onClick={onVer} aria-label={`Ver ${titulo.toLowerCase()}`}>{valor}</Button> : <p className={`mt-2 font-mono text-3xl font-semibold ${destaque ? "text-primary" : ""}`}>{valor}</p>}
      <p className="mt-1 text-xs text-muted">{sub}</p>
    </div>
  );
}

function Painel2({ titulo, children, className = "" }: { titulo: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-border bg-surface p-5 ${className}`}>
      <h2 className="mb-4 text-sm font-medium uppercase tracking-wider text-muted">{titulo}</h2>
      {children}
    </section>
  );
}

function Mini({ rotulo, volume, unidade, propostas, divisor = 1 }: {
  rotulo: string;
  volume: ReturnType<typeof volumeInformado>;
  unidade: string;
  propostas: number;
  divisor?: number;
}) {
  return (
    <div className="rounded-lg bg-surface-muted/50 p-4">
      <p className="text-xs text-muted">{rotulo}</p>
      <p className="font-mono text-2xl font-semibold">{volume.total === null ? "Não identificado" : `${fmt(volume.total / divisor)} ${unidade}`}</p>
      <p className="mt-1 text-xs text-muted">{volume.informadas} de {propostas} propostas ganhas com dado informado</p>
    </div>
  );
}

function Contagem({ total, label, onClick }: { total: number; label: string; onClick: () => void }) {
  return <Button variant="link" className="h-auto p-0 font-mono" onClick={onClick} aria-label={label} title={label}>{fmt(total)}</Button>;
}

function TabelaConv({ linhas, onVer }: { linhas: { nome: string; total: number; ganhas: number; taxa: number }[]; onVer: (nome: string, ganhas: boolean) => void }) {
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[400px] table-fixed text-sm">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th className="w-[40%] pb-2 font-normal">Nome</th><th className="w-[16%] pb-2 text-right font-normal">Propostas</th>
          <th className="w-[14%] pb-2 text-right font-normal">Ganhas</th><th className="w-[30%] pb-2 pl-4 font-normal">Conversão</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l) => (
          <tr key={l.nome} className="border-t border-border">
            <td className="truncate py-2 pr-2" title={l.nome}>{l.nome}</td>
            <td className="py-2 text-right font-mono"><Contagem total={l.total} label={`Ver propostas — ${l.nome}`} onClick={() => onVer(l.nome, false)} /></td>
            <td className="py-2 text-right font-mono"><Contagem total={l.ganhas} label={`Ver propostas ganhas — ${l.nome}`} onClick={() => onVer(l.nome, true)} /></td>
            <td className="py-2 pl-4">
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 rounded-full bg-surface-muted"><div className="h-1.5 rounded-full bg-[var(--chart-2)]" style={{ width: `${l.taxa * 100}%` }} /></div>
                <span className="w-12 text-right font-mono text-xs">{pct(l.taxa)}</span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}
