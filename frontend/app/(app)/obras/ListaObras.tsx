"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Carregando } from "@/components/historico/comum";
import { Alerta, botao, campo, card, NaoIdentificado, SeloSituacao, Texto } from "@/components/ui";
import { BarraDeArea } from "./BarraDeArea";
import { ResumoAcervo } from "./ResumoAcervo";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import { useConsultaAcervo, type ObraDoAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { MAXIMO_COMPARACAO, MINIMO_COMPARACAO } from "@/lib/comparacao";
import { normalizar } from "@/lib/historico";
import { rotas } from "@/lib/rotas";

const STATUS: Record<string, string> = {
  concluida: "Concluída",
  em_andamento: "Em andamento",
  planejada: "Planejada",
};

const local = (o: ObraDoAcervo) => (o.cidade || o.uf ? [o.cidade, o.uf].filter(Boolean).join("/") : null);
const tipologia = (o: ObraDoAcervo) => (o.tipologia === "não identificado" ? null : o.tipologia);
const area = (o: ObraDoAcervo) => (o.area_m2 === null ? null : Number(o.area_m2));

export function ListaObras() {
  const empresa = empresaAtiva(useSessao());
  const { ler, escrever } = useParametrosUrl();
  const selecionada = ler("id");
  // /referencias traz todas as obras (o /obras devolve só as 6 mais recentes).
  const consulta = useConsultaAcervo<ObraDoAcervo[]>(empresa?.id, "/referencias");
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("");
  const [filtroTipologia, setFiltroTipologia] = useState("");
  const [marcadas, setMarcadas] = useState<number[]>([]);

  const todas = useMemo(() => (consulta && "dados" in consulta ? consulta.dados : []), [consulta]);
  const tipologias = useMemo(
    () => [...new Set(todas.map((o) => o.tipologia))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [todas],
  );
  const filtradas = useMemo(() => {
    const termo = normalizar(busca.trim());
    return todas
      .filter(
        (o) =>
          (!termo || normalizar(`${o.nome} ${o.cidade ?? ""} ${o.uf ?? ""}`).includes(termo)) &&
          (!status || o.status === status) &&
          (!filtroTipologia || o.tipologia === filtroTipologia),
      )
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  }, [todas, busca, status, filtroTipologia]);

  const maiorArea = useMemo(() => Math.max(0, ...filtradas.map((o) => area(o) ?? 0)), [filtradas]);
  const alternar = (id: number) =>
    setMarcadas((atual) => (atual.includes(id) ? atual.filter((m) => m !== id) : [...atual, id]));
  const cheio = marcadas.length >= MAXIMO_COMPARACAO;
  const podeComparar = marcadas.length >= MINIMO_COMPARACAO;
  const comparar = () => escrever({ comparar: marcadas.join(","), id: null }, { modo: "push" });
  const filtrando = Boolean(busca || status || filtroTipologia);

  if (!empresa) return null;
  if (!consulta) return <Carregando rotulo="Carregando obras…" />;
  if ("erro" in consulta) {
    return (
      <Alerta tom="danger" titulo="Obras indisponíveis">
        {consulta.erro}
      </Alerta>
    );
  }
  if (todas.length === 0) return <p className={`${card} p-6 text-muted`}>Nenhuma obra cadastrada nesta empresa.</p>;

  const caixa = (o: ObraDoAcervo) => (
    <label className="flex size-10 shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        checked={marcadas.includes(o.id)}
        disabled={cheio && !marcadas.includes(o.id)}
        onChange={() => alternar(o.id)}
        aria-label={`Comparar ${o.nome}`}
        className="size-5 accent-primary"
      />
    </label>
  );

  return (
    <>
      <ResumoAcervo obras={filtradas} />

      <section aria-label="Filtros" className="grid gap-3 @sm:grid-cols-2 @3xl:grid-cols-[2fr_1fr_1fr]">
        <label className="relative flex flex-col gap-1 text-sm font-medium @sm:col-span-2 @3xl:col-span-1">
          Buscar
          <Search aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 size-4 text-muted" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Nome ou cidade"
            className={`${campo} h-11 pl-9 font-normal`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Situação
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${campo} h-11 font-normal`}>
            <option value="">Todas</option>
            {Object.entries(STATUS).map(([v, r]) => (
              <option key={v} value={v}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Tipologia
          <select value={filtroTipologia} onChange={(e) => setFiltroTipologia(e.target.value)} className={`${campo} h-11 font-normal`}>
            <option value="">Todas</option>
            {tipologias.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </section>

      <p aria-live="polite" className="-mt-4 text-sm text-muted">
        {filtradas.length} de {todas.length} obras. Marque de {MINIMO_COMPARACAO} a {MAXIMO_COMPARACAO} para comparar.
      </p>

      {filtradas.length === 0 ? (
        <div className={`${card} flex flex-col items-start gap-3 p-6`}>
          <p className="text-muted">Nenhuma obra com esses filtros.</p>
          {filtrando ? (
            <button
              type="button"
              onClick={() => {
                setBusca("");
                setStatus("");
                setFiltroTipologia("");
              }}
              className={botao.secundario}
            >
              Limpar filtros
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="lista-compactavel overflow-hidden rounded-xl border border-border bg-surface max-[759px]:border-0 max-[759px]:bg-transparent">
            <table className="tabela-cartoes w-full text-left text-sm">
              <caption className="sr-only">Obras da empresa</caption>
              <thead className="bg-surface-muted text-xs text-muted">
                <tr>
                  <th scope="col" className="h-10 w-12 px-1 font-medium">
                    <span className="sr-only">Comparar</span>
                  </th>
                  <th scope="col" className="h-10 px-3 font-medium">Obra</th>
                  <th scope="col" data-col-opcional className="h-10 px-3 font-medium">Tipologia</th>
                  <th scope="col" data-col-opcional className="h-10 px-3 font-medium">Local</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Ano</th>
                  <th scope="col" data-col-opcional className="h-10 px-3 font-medium">Área</th>
                  <th scope="col" className="h-10 px-3 font-medium">Situação</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((o) => (
                  <tr
                    key={o.id}
                    aria-selected={String(o.id) === selecionada ? true : undefined}
                    className={`relative border-t border-border transition-colors duration-150 motion-reduce:transition-none hover:bg-surface-muted focus-within:bg-surface-muted ${String(o.id) === selecionada ? "bg-primary-soft" : ""}`}
                  >
                    <td className="relative z-10 px-1 max-[759px]:absolute max-[759px]:top-2 max-[759px]:right-2 max-[759px]:!block max-[759px]:!min-h-0 max-[759px]:!p-0">{caixa(o)}</td>
                    <td data-label="Obra" className="px-3 py-2 max-[759px]:!pr-12">
                      <Link
                        href={rotas.obras({ id: o.id })}
                        scroll={false}
                        className="font-semibold text-foreground break-words after:absolute after:inset-0 after:content-[''] hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      >
                        {o.nome}
                      </Link>
                    </td>
                    <td data-label="Tipologia" data-col-opcional className="px-3 py-2"><Texto valor={tipologia(o)} /></td>
                    <td data-label="Local" data-col-opcional className="px-3 py-2">{local(o) ?? <NaoIdentificado />}</td>
                    <td data-label="Ano" className="px-3 py-2 md:text-right tabular-nums">{o.ano ?? <NaoIdentificado />}</td>
                    <td data-label="Área" data-col-opcional className="px-3 py-2"><BarraDeArea area={area(o)} maxima={maiorArea} /></td>
                    <td data-label="Situação" className="px-3 py-2">
                      <SeloSituacao status={o.status} rotulo={STATUS[o.status] ?? o.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {marcadas.length > 0 ? (
        <>
        <div aria-hidden="true" className="h-12" />
        <div
          role="region"
          aria-label="Comparar obras marcadas"
          className="no-print fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-xl border border-noite-border bg-noite p-2 pl-5 text-noite-foreground shadow-lg md:inset-x-auto md:bottom-6 md:left-1/2 md:min-w-[26rem] md:-translate-x-1/2"
        >
          <p aria-live="polite" className="text-sm">
            <strong className="font-semibold tabular-nums">{marcadas.length}</strong>{" "}
            {marcadas.length === 1 ? "obra marcada" : "obras marcadas"}
            {!podeComparar ? <span className="block text-xs opacity-80">Marque mais {MINIMO_COMPARACAO - marcadas.length} para comparar</span> : null}
          </p>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setMarcadas([])} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              Limpar
            </button>
            <button type="button" onClick={comparar} disabled={!podeComparar} className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">
              Comparar
            </button>
          </div>
        </div>
        </>
      ) : null}
    </>
  );
}
