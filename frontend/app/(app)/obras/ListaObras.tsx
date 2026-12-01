"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Carregando } from "@/components/historico/comum";
import { TabelaRolavel } from "@/components/TabelaRolavel";
import { Alerta, botao, campo, card, NaoIdentificado, SeloSituacao, Texto, Valor } from "@/components/ui";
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
      <section aria-label="Filtros" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
        <label className="relative flex flex-col gap-1 text-sm font-medium sm:col-span-2 lg:col-span-1">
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
          <ul className="flex flex-col gap-2 md:hidden" aria-label="Obras da empresa">
            {filtradas.map((o) => (
              <li
                key={o.id}
                className={`${card} flex items-stretch gap-1 py-1 pr-1 pl-1 ${String(o.id) === selecionada ? "border-primary bg-primary-soft" : ""}`}
              >
                {caixa(o)}
                <Link
                  href={rotas.obras({ id: o.id })}
                  scroll={false}
                  className="flex min-h-12 min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-md py-1.5 pr-2 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="font-semibold text-primary wrap-anywhere">{o.nome}</span>
                  <span className="text-sm text-muted">
                    {[local(o), o.ano].filter(Boolean).join(" · ") || <NaoIdentificado />}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <Valor valor={area(o)} unidade="m²" casas={0} />
                    <span className="text-muted">{tipologia(o) ?? <NaoIdentificado />}</span>
                    <SeloSituacao status={o.status} rotulo={STATUS[o.status] ?? o.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <div className="hidden md:block">
            <TabelaRolavel rotulo="Obras da empresa">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <caption className="sr-only">Obras da empresa</caption>
                <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                  <tr>
                    <th scope="col" className="h-10 w-12 px-1 font-medium">
                      <span className="sr-only">Comparar</span>
                    </th>
                    <th scope="col" className="h-10 px-3 font-medium">Obra</th>
                    <th scope="col" className="h-10 px-3 font-medium">Tipologia</th>
                    <th scope="col" className="h-10 px-3 font-medium">Local</th>
                    <th scope="col" className="h-10 px-3 text-right font-medium">Ano</th>
                    <th scope="col" className="h-10 px-3 text-right font-medium">Área</th>
                    <th scope="col" className="h-10 px-3 font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((o) => (
                    <tr
                      key={o.id}
                      aria-selected={String(o.id) === selecionada ? true : undefined}
                      className={`relative border-t border-border transition-colors duration-150 hover:bg-surface-muted focus-within:bg-surface-muted ${String(o.id) === selecionada ? "bg-primary-soft" : ""}`}
                    >
                      <td className="relative z-10 px-1">{caixa(o)}</td>
                      <td className="px-3 py-2">
                        <Link
                          href={rotas.obras({ id: o.id })}
                          scroll={false}
                          className="font-medium text-primary after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                        >
                          {o.nome}
                        </Link>
                      </td>
                      <td className="px-3 py-2"><Texto valor={tipologia(o)} /></td>
                      <td className="px-3 py-2">{local(o) ?? <NaoIdentificado />}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{o.ano ?? <NaoIdentificado />}</td>
                      <td className="px-3 py-2 text-right"><Valor valor={area(o)} unidade="m²" casas={0} /></td>
                      <td className="px-3 py-2">
                        <SeloSituacao status={o.status} rotulo={STATUS[o.status] ?? o.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaRolavel>
          </div>
        </>
      )}

      {marcadas.length > 0 ? (
        <>
        <div aria-hidden="true" className="h-12" />
        <div
          role="region"
          aria-label="Comparar obras marcadas"
          className="no-print fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-2 pl-4 shadow-lg md:inset-x-auto md:bottom-6 md:left-1/2 md:min-w-[26rem] md:-translate-x-1/2"
        >
          <p aria-live="polite" className="text-sm">
            <strong className="font-semibold tabular-nums">{marcadas.length}</strong>{" "}
            {marcadas.length === 1 ? "obra marcada" : "obras marcadas"}
            {!podeComparar ? <span className="block text-xs text-muted">Marque mais {MINIMO_COMPARACAO - marcadas.length} para comparar</span> : null}
          </p>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setMarcadas([])} className={`${botao.secundario} px-3`}>
              Limpar
            </button>
            <button type="button" onClick={comparar} disabled={!podeComparar} className={botao.primario}>
              Comparar
            </button>
          </div>
        </div>
        </>
      ) : null}
    </>
  );
}
