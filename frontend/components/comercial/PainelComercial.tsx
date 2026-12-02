"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { taxaConversao, prazoMedioDias, contarPor, conversaoPor, volumeInformado, GANHAS, PERDIDAS, ABERTAS } from "@/lib/comercial/metrics";
import { daApi, filtrarPropostas, type FiltroPropostas, type PropostaDaApi, type PropostaDetalhada } from "@/lib/comercial/proposal-details";
import { useConsultaAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { ProposalList } from "./ProposalList";
import { card, NaoIdentificado } from "@/components/ui";
import { Info } from "lucide-react";
import { formatarNumero, formatarPct } from "@/lib/formato";
import { Button } from "./Button";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import { rotas } from "@/lib/rotas";

const fmt = (n: number) => formatarNumero(n, 0);
// Sem dado para calcular, o painel mostra "Não identificado", nunca zero.
const pct = (n: number) => formatarPct(n * 100, 1);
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
        <Link href={rotas.projetar()} className="mt-3 inline-flex min-h-10 items-center font-medium text-primary-text underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Planejar um orçamento</Link>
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

  const faltando = [semDado(d.segmentos) ? "segmento" : null, semDado(d.tipos) ? "tipo de proposta" : null].filter(Boolean) as string[];
  const maiorEstado = Math.max(...d.estados.map((e) => e.total), 1);

  return (
    <div data-painel-comercial className="text-foreground">
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-xl">Gestão comercial</h3>
            <p className="mt-1 text-sm text-muted">{fmt(d.total)} propostas {ano ? `em ${ano}` : `de ${ANOS[0]} a ${ANOS[ANOS.length - 1]}`}</p>
          </div>
          <div role="group" className="inline-flex self-start rounded-lg border border-border bg-surface p-1 sm:self-auto" aria-label="Filtrar por ano">
            <AnoLink ativo={!ano} label="Todos" aoEscolher={() => escrever({ ano: null })} />
            {ANOS.map((a) => <AnoLink key={a} ativo={ano === a} label={String(a)} aoEscolher={() => escrever({ ano: String(a) })} />)}
          </div>
        </header>

        <section aria-label="Indicadores" className={`${card} grid grid-cols-2 lg:grid-cols-4`}>
          <Kpi titulo="Propostas" valor={fmt(d.total)} sub={`${fmt(d.clientes)} clientes diferentes`} onVer={() => setConsulta({ titulo: "Todas as propostas", filtro: {} })} />
          <Kpi titulo="Taxa de conversão" valor={d.conv === null ? null : formatarPct(d.conv * 100, 1)} sub="ganhas ÷ (ganhas + perdidas)" />
          <Kpi titulo="Propostas ganhas" valor={fmt(d.ganhas)} sub={`${fmt(d.abertas)} ainda em aberto`} onVer={() => abrirResultado("Ganhas")} />
          <Kpi titulo="Prazo médio de entrega" valor={d.prazo === null ? null : fmt(d.prazo)} unidade="dias" sub="da solicitação à validação" />
        </section>

        <section className="grid gap-6 xl:grid-cols-12">
          <Painel2 titulo="Propostas e conversão por ano" className="xl:col-span-8">
            <div role="img" aria-label={`Gráfico de propostas e conversão por ano. ${d.porAno.map((x) => `${x.ano}: ${fmt(x.propostas)} propostas, conversão ${x.conversao === null ? "não identificada" : formatarPct(x.conversao, 1)}`).join("; ")}.`}>
              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <p className="mb-2 text-sm text-muted">Propostas por ano</p>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={d.porAno} margin={{ top: 22, right: 4, left: -18, bottom: 0 }}>
                      <CartesianGrid stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="ano" {...axis} tickLine={false} axisLine={{ stroke: "var(--border-input)" }} />
                      <YAxis {...axis} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip {...tip} cursor={{ fill: "var(--surface-muted)" }} />
                      <Bar dataKey="propostas" name="Propostas" radius={[4, 4, 0, 0]} maxBarSize={56} isAnimationActive={animar}>
                        {d.porAno.map((x) => <Cell key={x.ano} fill={ano && String(ano) !== x.ano ? "var(--surface-muted)" : "var(--chart-1)"} />)}
                        <LabelList dataKey="propostas" position="top" fill="var(--foreground)" fontSize={13} fontWeight={600} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div>
                  <p className="mb-2 text-sm text-muted">Conversão por ano</p>
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={d.porAno} margin={{ top: 22, right: 16, left: -10, bottom: 0 }}>
                      <CartesianGrid stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="ano" {...axis} tickLine={false} axisLine={{ stroke: "var(--border-input)" }} padding={{ left: 24, right: 24 }} />
                      <YAxis {...axis} tickLine={false} axisLine={false} unit="%" width={48} domain={[0, 100]} />
                      <Tooltip {...tip} formatter={(v) => [`${String(v)}%`, "Conversão"]} />
                      <Line dataKey="conversao" name="Conversão" stroke="var(--chart-2)" strokeWidth={2.5} dot={{ r: 4, fill: "var(--surface)", strokeWidth: 2 }} isAnimationActive={animar}>
                        <LabelList dataKey="conversao" position="top" formatter={(v: unknown) => `${String(v)}%`} fill="var(--foreground)" fontSize={13} fontWeight={600} />
                      </Line>
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </Painel2>

          <Painel2 titulo="Resultado das propostas" className="xl:col-span-4">
            <Resultado funil={d.funil} total={d.total} aoVer={abrirResultado} />
          </Painel2>
        </section>

        {faltando.length ? (
          <p className="flex items-start gap-3 rounded-xl border border-dashed border-border-input px-4 py-3 text-sm text-muted">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary-text" />
            <span>
              <strong className="font-semibold text-foreground">Mais análises ficam disponíveis com dados completos.</strong> Preencha {faltando.join(" e ")} nas propostas para ver a conversão por {faltando.join(" e por ")}.
            </span>
          </p>
        ) : null}

        <section className={`grid gap-6 ${semDado(d.segmentos) ? "" : "lg:grid-cols-2"}`}>
          {semDado(d.segmentos) ? null : <Painel2 titulo="Conversão por segmento"><TabelaConv linhas={d.segmentos} onVer={(nome, ganhas) => abrirGrupo("segmento", nome, ganhas)} /></Painel2>}
          <Painel2 titulo="Conversão por categoria"><TabelaConv linhas={d.categorias} onVer={(nome, ganhas) => abrirGrupo("categoria", nome, ganhas)} /></Painel2>
        </section>

        <section className={`grid gap-6 ${semDado(d.tipos) ? "lg:grid-cols-2" : "lg:grid-cols-3"}`}>
          <Painel2 titulo="Propostas por estado">
            <ul className="flex flex-col gap-1">
              {d.estados.map((e) => (
                <li key={e.nome}>
                  <button type="button" onClick={() => abrirGrupo("estado", e.nome)} aria-label={`${e.nome}: ${fmt(e.total)} propostas. Ver propostas`} className="group grid w-full grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 rounded-md py-1.5 text-sm hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                    <span className="pl-1 text-left font-medium">{e.nome}</span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-surface-muted"><span className="painel-barra block h-full rounded-full bg-chart-1" style={{ width: `${(e.total / maiorEstado) * 100}%` }} /></span>
                    <span className="pr-1 text-right tabular-nums group-hover:text-primary-text group-hover:underline">{fmt(e.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Painel2>
          {!semDado(d.tipos) && <Painel2 titulo="Tipo de proposta">
            <ul className="space-y-4 pt-1">
              {d.tipos.map((t) => (
                <li key={t.nome}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm"><span>{t.nome}</span><Contagem total={t.total} label={`Ver propostas — ${t.nome}`} onClick={() => abrirGrupo("tipo", t.nome)} /></div>
                  <div className="h-2 rounded-full bg-surface-muted"><div className="painel-barra h-2 rounded-full bg-primary" style={{ width: `${d.total ? (t.total / d.total) * 100 : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          </Painel2>}
          <Painel2 titulo="Volume das obras ganhas">
            <div className="flex flex-col divide-y divide-border">
              <Mini rotulo="Área construída" volume={d.area} unidade="m²" propostas={d.ganhas} />
              <Mini rotulo="Concreto" volume={d.concreto} unidade="m³" propostas={d.ganhas} />
              <Mini rotulo="Aço civil" volume={d.aco} unidade="t" propostas={d.ganhas} divisor={1000} />
            </div>
          </Painel2>
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <Painel2 titulo="Principais clientes"><TabelaConv linhas={d.clientesTop} onVer={(nome, ganhas) => abrirGrupo("cliente", nome, ganhas)} /></Painel2>
          <Painel2 titulo="Desempenho por orçamentista"><TabelaConv linhas={d.orc} onVer={(nome, ganhas) => abrirGrupo("orcamentista", nome, ganhas)} /></Painel2>
        </section>

        <footer className="text-xs text-muted">Fonte: propostas cadastradas no TRAÇO para esta empresa. Campos sem dado aparecem como “Não informado” ou “Não identificado”.</footer>
      </div>
      {consulta && <ProposalList key={`${ano ?? "todos"}-${consulta.titulo}`} titulo={consulta.titulo} lista={filtrarPropostas(lista, consulta.filtro)} ano={ano} onClose={() => setConsulta(null)} />}
    </div>
  );
}

/** Resultado como barra única empilhada, com rótulo direto em cada parte (cor nunca é o único sinal). */
function Resultado({ funil, total, aoVer }: { funil: { nome: string; total: number; cor: string }[]; total: number; aoVer: (nome: string) => void }) {
  const decididas = funil.filter((x) => x.nome !== "Em aberto").reduce((s, x) => s + x.total, 0);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex h-12 overflow-hidden rounded-lg" role="img" aria-label={funil.map((x) => `${x.nome}: ${fmt(x.total)}`).join(", ")}>
        {funil.filter((x) => x.total > 0).map((x, i) => (
          <span key={x.nome} className={`painel-barra block h-full ${i ? "border-l-2 border-surface" : ""}`} style={{ width: `${(x.total / Math.max(total, 1)) * 100}%`, background: x.cor }} />
        ))}
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {funil.map((x) => (
          <li key={x.nome} className="flex items-center justify-between gap-3 py-2">
            <span className="flex items-center gap-2.5 text-sm">
              <span aria-hidden="true" className="size-3 rounded-sm" style={{ background: x.cor }} />
              {x.nome}
              <span className="text-muted tabular-nums">{total ? formatarPct((x.total / total) * 100, 0) : "—"}</span>
            </span>
            <Contagem total={x.total} label={`Ver propostas ${x.nome.toLowerCase()}`} onClick={() => aoVer(x.nome)} />
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{fmt(decididas)} de {fmt(total)} propostas já têm resultado.</p>
    </div>
  );
}

function AnoLink({ ativo, label, aoEscolher }: { ativo: boolean; label: string; aoEscolher: () => void }) {
  return (
    <button type="button" onClick={aoEscolher} aria-pressed={ativo}
      className={`inline-flex min-h-9 min-w-12 items-center justify-center rounded-md px-3 text-sm font-medium tabular-nums transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${ativo ? "bg-primary text-primary-foreground" : "text-muted hover:bg-surface-muted hover:text-foreground"}`}>
      {label}
    </button>
  );
}

function Kpi({ titulo, valor, unidade, sub, onVer }: { titulo: string; valor: string | null; unidade?: string; sub: string; onVer?: () => void }) {
  const numero = valor === null ? (
    <NaoIdentificado />
  ) : (
    <span className="flex items-baseline gap-1.5">
      <span className="numero-kpi">{valor}</span>
      {unidade ? <span className="text-base text-muted">{unidade}</span> : null}
    </span>
  );
  return (
    <div className="flex min-w-0 flex-col gap-2 border-border p-5 [&:nth-child(odd)]:border-r max-lg:[&:nth-child(-n+2)]:border-b lg:[&:not(:last-child)]:border-r">
      <p className="text-sm text-muted">{titulo}</p>
      {onVer && valor !== null ? (
        <button type="button" onClick={onVer} aria-label={`${titulo}: ${valor}. Ver propostas`} className="self-start rounded-md text-left hover:text-primary-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {numero}
        </button>
      ) : (
        <div className="min-h-10">{numero}</div>
      )}
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

function Painel2({ titulo, children, className = "" }: { titulo: string; children: ReactNode; className?: string }) {
  return (
    <section className={`${card} min-w-0 p-5 sm:p-6 ${className}`}>
      <h3 className="mb-5 text-base">{titulo}</h3>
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
    <div className="py-3 first:pt-0 last:pb-0">
      <p className="text-sm text-muted">{rotulo}</p>
      <p className="mt-1 flex items-baseline gap-1.5">
        {volume.total === null ? <NaoIdentificado /> : <><span className="font-titulo text-2xl font-bold tabular-nums [font-stretch:112%]">{fmt(volume.total / divisor)}</span><span className="text-muted">{unidade}</span></>}
      </p>
      <p className="mt-1 text-xs text-muted">{volume.informadas} de {propostas} propostas ganhas com dado informado</p>
    </div>
  );
}

function Contagem({ total, label, onClick }: { total: number; label: string; onClick: () => void }) {
  return <Button variant="link" className="min-h-10 min-w-10 justify-end p-0 tabular-nums" onClick={onClick} aria-label={`${fmt(total)}: ${label}`} title={label}>{fmt(total)}</Button>;
}

function TabelaConv({ linhas, onVer }: { linhas: { nome: string; total: number; ganhas: number; taxa: number | null }[]; onVer: (nome: string, ganhas: boolean) => void }) {
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[400px] table-fixed text-sm">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th className="w-[40%] pb-2 font-semibold">Nome</th><th className="w-[16%] pb-2 text-right font-semibold">Propostas</th>
          <th className="w-[14%] pb-2 text-right font-semibold">Ganhas</th><th className="w-[30%] pb-2 pl-4 font-semibold">Conversão</th>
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
                <div className="h-1.5 flex-1 rounded-full bg-surface-muted"><div className="painel-barra h-1.5 rounded-full bg-chart-2" style={{ width: `${(l.taxa ?? 0) * 100}%` }} /></div>
                <span className="w-14 text-right text-xs tabular-nums" title={l.taxa === null ? "Não identificado: nenhuma proposta decidida" : undefined}>{l.taxa === null ? "—" : l.taxa === 0 ? "0%" : pct(l.taxa)}</span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}
