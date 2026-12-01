"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { taxaConversao, prazoMedioDias, contarPor, conversaoPor, volumeInformado, GANHAS, PERDIDAS, ABERTAS } from "@/lib/comercial/metrics";
import { daApi, filtrarPropostas, type FiltroPropostas, type PropostaDaApi, type PropostaDetalhada } from "@/lib/comercial/proposal-details";
import { useConsultaAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { ProposalList } from "./ProposalList";
import { card } from "@/components/ui";
import { formatarNumero, formatarPct } from "@/lib/formato";
import { Button } from "./Button";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import { rotas } from "@/lib/rotas";

const fmt = (n: number) => formatarNumero(n, 0);
// Sem dado para calcular, o painel mostra "Não identificado", nunca zero.
const pct = (n: number | null) => (n === null ? "Não identificado" : formatarPct(n * 100, 1));
const SEM_DADO = "Não informado";
const semDado = (linhas: { nome: string }[]) => linhas.every((l) => l.nome === SEM_DADO);
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)" } };
const axis = { stroke: "var(--muted)", fontSize: 12 };

const MOVIMENTO_REDUZIDO = "(prefers-reduced-motion: reduce)";
function useAnimarGraficos() {
  return !useSyncExternalStore(
    (aviso) => {
      const lista = window.matchMedia(MOVIMENTO_REDUZIDO);
      lista.addEventListener("change", aviso);
      return () => lista.removeEventListener("change", aviso);
    },
    () => window.matchMedia(MOVIMENTO_REDUZIDO).matches,
    () => true,
  );
}

export function PainelComercial() {
  const empresa = empresaAtiva(useSessao());
  const consulta = useConsultaAcervo<PropostaDaApi[]>(empresa?.id, "/propostas");
  const propostas = useMemo(() => (consulta && "dados" in consulta ? consulta.dados.map(daApi) : null), [consulta]);

  if (!empresa) return <Estado>Entre numa empresa para ver o painel.</Estado>;
  if (!consulta) return <Estado>Carregando indicadores comerciais…</Estado>;
  if ("erro" in consulta) return <Estado erro>{consulta.erro}</Estado>;
  if (!propostas?.length) {
    return (
      <Estado vazio>
        <span className="block font-medium text-foreground">Nenhuma proposta cadastrada nesta empresa ainda.</span>
        <span className="mt-1 block">Os indicadores de conversão, clientes e volume aparecem aqui quando houver propostas. Comece planejando um orçamento.</span>
        <Link href={rotas.projetar()} className="mt-3 inline-flex min-h-10 items-center font-medium text-[var(--primary-text)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Planejar um orçamento</Link>
      </Estado>
    );
  }
  return <Painel propostas={propostas} />;
}

function Estado({ children, erro, vazio }: { children: ReactNode; erro?: boolean; vazio?: boolean }) {
  return (
    <div data-painel-comercial className="text-foreground">
      <div role={erro ? "alert" : "status"} className={`${vazio ? `${card} p-5` : ""} ${erro ? "text-danger" : "text-muted"}`}>{children}</div>
    </div>
  );
}

function Painel({ propostas }: { propostas: PropostaDetalhada[] }) {
  const animar = useAnimarGraficos();
  const ANOS = useMemo(() => [...new Set(propostas.map((p) => p.ano))].sort(), [propostas]);
  const { ler, escrever } = useParametrosUrl();
  const anoSolicitado = Number(ler("ano"));
  const ano = ANOS.includes(anoSolicitado) ? anoSolicitado : undefined;
  const [consulta, setConsulta] = useState<{ titulo: string; filtro: FiltroPropostas } | null>(null);
  const lista = useMemo(() => (ano ? propostas.filter((p) => p.ano === ano) : propostas), [ano, propostas]);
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
        const taxa = taxaConversao(ps);
        return { ano: String(a), propostas: ps.length, conversao: taxa === null ? null : Math.round(taxa * 1000) / 10 };
      }),
      segmentos: conversaoPor(lista, (p) => p.segmento, 6),
      categorias: conversaoPor(lista, (p) => p.categoria, 6),
      tipos: contarPor(lista, (p) => p.tipo, 5),
      estados: contarPor(lista, (p) => p.estado, 8),
      clientesTop: conversaoPor(lista, (p) => p.cliente, 10),
      orc: conversaoPor(lista.filter((p) => p.orcamentista !== "Outros"), (p) => p.orcamentista, 8),
    };
  }, [lista, propostas, ANOS]);

  return (
    <div data-painel-comercial className="text-foreground">
      <div className="space-y-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Gestão comercial</h2>
            <p className="mt-1 text-sm text-muted">{fmt(d.total)} propostas {ano ? `em ${ano}` : `de ${ANOS[0]} a ${ANOS[ANOS.length - 1]}`}</p>
          </div>
          <div role="group" className="flex flex-wrap gap-2" aria-label="Filtrar por ano">
            <AnoLink ativo={!ano} label="Todos" aoEscolher={() => escrever({ ano: null })} />
            {ANOS.map((a) => <AnoLink key={a} ativo={ano === a} label={String(a)} aoEscolher={() => escrever({ ano: String(a) })} />)}
          </div>
        </header>

        <section className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
          <Kpi titulo="Propostas" valor={fmt(d.total)} sub={`${fmt(d.clientes)} clientes diferentes`} onVer={() => setConsulta({ titulo: "Todas as propostas", filtro: {} })} />
          <Kpi titulo="Taxa de conversão" valor={pct(d.conv)} sub="ganhas ÷ (ganhas + perdidas)" destaque />
          <Kpi titulo="Propostas ganhas" valor={fmt(d.ganhas)} sub={`${fmt(d.abertas)} ainda em aberto`} onVer={() => abrirResultado("Ganhas")} />
          <Kpi titulo="Prazo médio de entrega" valor={d.prazo === null ? "Não identificado" : `${fmt(d.prazo)} dias`} sub="da solicitação à validação" />
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <Painel2 titulo="Propostas e conversão por ano" className="lg:col-span-2">
            <div role="img" aria-label={`Gráfico de propostas e conversão por ano. ${d.porAno.map((x) => `${x.ano}: ${fmt(x.propostas)} propostas, conversão ${x.conversao === null ? "não identificada" : formatarPct(x.conversao, 1)}`).join("; ")}.`}>
            <p className="mb-1 text-xs font-medium text-muted">Propostas por ano</p>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={d.porAno}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="ano" {...axis} />
                <YAxis {...axis} />
                <Tooltip {...tip} cursor={{ fill: "var(--surface-muted)" }} />
                <Bar dataKey="propostas" name="Propostas" radius={[4, 4, 0, 0]} isAnimationActive={animar}>
                  {d.porAno.map((x) => <Cell key={x.ano} fill={ano && String(ano) !== x.ano ? "var(--surface-muted)" : "var(--chart-1)"} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 mb-1 text-xs font-medium text-muted">Taxa de conversão por ano (ganhas ÷ ganhas + perdidas)</p>
            <ResponsiveContainer width="100%" height={170}>
              <LineChart data={d.porAno} margin={{ top: 20, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="ano" {...axis} padding={{ left: 32, right: 32 }} />
                <YAxis {...axis} unit="%" width={45} domain={[0, 100]} />
                <Tooltip {...tip} formatter={(v) => [`${String(v)}%`, "Conversão"]} />
                <Line dataKey="conversao" name="Conversão" stroke="var(--chart-2)" strokeWidth={2.5} dot={{ r: 4 }} isAnimationActive={animar}>
                  <LabelList dataKey="conversao" position="top" formatter={(v: unknown) => `${String(v)}%`} fill="var(--foreground)" fontSize={12} />
                </Line>
              </LineChart>
            </ResponsiveContainer>
            </div>
          </Painel2>

          <Painel2 titulo="Resultado das propostas" className="flex flex-col">
            <div className="flex flex-1 flex-col justify-center gap-4">
            <div aria-hidden="true">
            <ResponsiveContainer width="100%" height={260}>
              <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                <Pie rootTabIndex={-1} data={d.funil} dataKey="total" nameKey="nome" innerRadius="62%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive={animar} onClick={(x) => abrirResultado(String(x.nome))} className="cursor-pointer">
                  {d.funil.map((x) => <Cell key={x.nome} fill={x.cor} />)}
                </Pie>
                <Tooltip {...tip} />
              </PieChart>
            </ResponsiveContainer>
            </div>
            <ul className="space-y-2 text-sm">
              {d.funil.map((x) => (
                <li key={x.nome} className="flex items-center justify-between">
                  <span className="flex items-center gap-2"><span className="size-3 rounded-sm" style={{ background: x.cor }} />{x.nome}</span>
                  <Contagem total={x.total} label={`Ver propostas ${x.nome.toLowerCase()}`} onClick={() => abrirResultado(x.nome)} />
                </li>
              ))}
            </ul>
            </div>
          </Painel2>
        </section>

        <section className={`grid gap-4 ${semDado(d.segmentos) ? "" : "lg:grid-cols-2"}`}>
          {semDado(d.segmentos) ? <CartaoVazio titulo="Conversão por segmento" convite="Preencha o segmento nas propostas para ver a conversão por segmento." /> : <Painel2 titulo="Conversão por segmento"><TabelaConv linhas={d.segmentos} onVer={(nome, ganhas) => abrirGrupo("segmento", nome, ganhas)} /></Painel2>}
          <Painel2 titulo="Conversão por categoria"><TabelaConv linhas={d.categorias} onVer={(nome, ganhas) => abrirGrupo("categoria", nome, ganhas)} /></Painel2>
        </section>

        <section className={`grid gap-4 ${semDado(d.tipos) ? "lg:grid-cols-2" : "lg:grid-cols-3"}`}>
          {semDado(d.tipos) && <CartaoVazio titulo="Tipo de proposta" convite="Preencha o tipo nas propostas para ver a distribuição por tipo." />}
          <Painel2 titulo="Propostas por estado">
            <div aria-hidden="true">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={d.estados} layout="vertical" margin={{ left: 0 }}>
                <XAxis type="number" {...axis} />
                <YAxis type="category" dataKey="nome" {...axis} width={40} />
                <Tooltip {...tip} cursor={{ fill: "var(--surface-muted)" }} />
                <Bar dataKey="total" name="Propostas" fill="var(--chart-3)" radius={[0, 4, 4, 0]} className="cursor-pointer" onClick={(x) => abrirGrupo("estado", String(x.nome))} />
              </BarChart>
            </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {d.estados.map((e) => <Button key={e.nome} variant="link" size="sm" className="px-1" onClick={() => abrirGrupo("estado", e.nome)} aria-label={`Ver propostas — ${e.nome}`}>{e.nome} · {fmt(e.total)}</Button>)}
            </div>
          </Painel2>
          {!semDado(d.tipos) && <Painel2 titulo="Tipo de proposta">
            <ul className="space-y-4 pt-2">
              {d.tipos.map((t) => (
                <li key={t.nome}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm"><span>{t.nome}</span><Contagem total={t.total} label={`Ver propostas — ${t.nome}`} onClick={() => abrirGrupo("tipo", t.nome)} /></div>
                  <div className="h-2 rounded-full bg-surface-muted"><div className="h-2 rounded-full bg-primary transition-[width] duration-300 ease-out" style={{ width: `${d.total ? (t.total / d.total) * 100 : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          </Painel2>}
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

        <footer className="pt-4 text-xs text-muted">Fonte: propostas cadastradas no TRAÇO para esta empresa. Campos sem dado aparecem como “Não informado” ou “Não identificado”.</footer>
      </div>
      {consulta && <ProposalList key={`${ano ?? "todos"}-${consulta.titulo}`} titulo={consulta.titulo} lista={filtrarPropostas(lista, consulta.filtro)} ano={ano} onClose={() => setConsulta(null)} />}
    </div>
  );
}

function AnoLink({ ativo, label, aoEscolher }: { ativo: boolean; label: string; aoEscolher: () => void }) {
  return (
    <button type="button" onClick={aoEscolher} aria-pressed={ativo}
      className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-md border px-3 text-sm font-medium tabular-nums transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${ativo ? "border-primary bg-primary text-primary-foreground" : "border-border-input bg-surface text-foreground hover:bg-surface-muted"}`}>
      {label}
    </button>
  );
}

function Kpi({ titulo, valor, sub, destaque, onVer }: { titulo: string; valor: string; sub: string; destaque?: boolean; onVer?: () => void }) {
  return (
    <div className={`rounded-lg border p-5 shadow-xs ${destaque ? "border-primary/50 bg-primary/10" : "border-border bg-surface"}`}>
      <p className="text-xs uppercase tracking-wider text-muted">{titulo}</p>
      {onVer ? <Button variant="link" className="mt-2 min-h-10 p-0 tabular-nums text-3xl font-semibold" onClick={onVer} aria-label={`Ver ${titulo.toLowerCase()}`}>{valor}</Button> : <p className={`mt-2 tabular-nums text-3xl font-semibold ${destaque ? "text-primary" : ""}`}>{valor}</p>}
      <p className="mt-1 text-xs text-muted">{sub}</p>
    </div>
  );
}

function Painel2({ titulo, children, className = "" }: { titulo: string; children: ReactNode; className?: string }) {
  return (
    <section className={`${card} min-w-0 p-5 ${className}`}>
      <h2 className="mb-4 text-sm font-medium uppercase tracking-wider text-muted">{titulo}</h2>
      {children}
    </section>
  );
}

function CartaoVazio({ titulo, convite }: { titulo: string; convite: string }) {
  return (
    <section className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg lg:col-span-full border border-dashed border-input px-4 py-3 text-sm">
      <h2 className="font-medium uppercase tracking-wider text-muted text-xs">{titulo}</h2>
      <p className="text-muted">{convite}</p>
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
      <p className="tabular-nums text-2xl font-semibold">{volume.total === null ? "Não identificado" : `${fmt(volume.total / divisor)} ${unidade}`}</p>
      <p className="mt-1 text-xs text-muted">{volume.informadas} de {propostas} propostas ganhas com dado informado</p>
    </div>
  );
}

function Contagem({ total, label, onClick }: { total: number; label: string; onClick: () => void }) {
  return <Button variant="link" className="min-h-10 min-w-10 justify-end p-0 tabular-nums" onClick={onClick} aria-label={label} title={label}>{fmt(total)}</Button>;
}

function TabelaConv({ linhas, onVer }: { linhas: { nome: string; total: number; ganhas: number; taxa: number | null }[]; onVer: (nome: string, ganhas: boolean) => void }) {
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
            <td className="py-2 text-right tabular-nums"><Contagem total={l.total} label={`Ver propostas — ${l.nome}`} onClick={() => onVer(l.nome, false)} /></td>
            <td className="py-2 text-right tabular-nums"><Contagem total={l.ganhas} label={`Ver propostas ganhas — ${l.nome}`} onClick={() => onVer(l.nome, true)} /></td>
            <td className="py-2 pl-4">
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 rounded-full bg-surface-muted"><div className="h-1.5 rounded-full bg-[var(--chart-2)] transition-[width] duration-300 ease-out" style={{ width: `${(l.taxa ?? 0) * 100}%` }} /></div>
                <span className="w-14 text-right text-xs tabular-nums" title={l.taxa === null ? "Não identificado: nenhuma proposta decidida" : undefined}>{l.taxa === null ? "—" : l.taxa === 0 ? "0%" : pct(l.taxa)}</span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}
