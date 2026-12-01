"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Cabecalho, Carregando } from "@/components/historico/comum";
import { Alerta, botao, campo, card, NaoIdentificado, Texto, Valor } from "@/components/ui";
import { useConsultaAcervo, type ObraDoAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { MAXIMO_COMPARACAO, MINIMO_COMPARACAO } from "@/lib/comparacao";
import { normalizar } from "@/lib/historico";
import { TabelaRolavel } from "@/components/TabelaRolavel";

const STATUS: Record<string, string> = {
  concluida: "Concluída",
  em_andamento: "Em andamento",
  planejada: "Planejada",
};

export default function Obras() {
  const empresa = empresaAtiva(useSessao());
  // /referencias traz todas as obras (o /obras devolve só as 6 mais recentes).
  const consulta = useConsultaAcervo<ObraDoAcervo[]>(empresa?.id, "/referencias");
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("");
  const [tipologia, setTipologia] = useState("");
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
          (!tipologia || o.tipologia === tipologia),
      )
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  }, [todas, busca, status, tipologia]);

  const alternar = (id: number) =>
    setMarcadas((atual) => (atual.includes(id) ? atual.filter((m) => m !== id) : [...atual, id]));
  const cheio = marcadas.length >= MAXIMO_COMPARACAO;

  return (
    <>
      <title>Obras | TRAÇO</title>
      <Cabecalho
        titulo="Obras"
        descricao="Todas as obras da empresa. Abra uma obra para ver os itens de planilha, os indicadores históricos, os custos por centro de custo, os quantitativos e os arquivos."
      />

      {!empresa ? null : !consulta ? (
        <Carregando rotulo="Carregando obras…" />
      ) : "erro" in consulta ? (
        <Alerta tom="danger" titulo="Obras indisponíveis">
          {consulta.erro}
        </Alerta>
      ) : todas.length === 0 ? (
        <p className={`${card} p-6 text-muted`}>Nenhuma obra cadastrada nesta empresa.</p>
      ) : (
        <>
          <section aria-label="Filtros" className={`${card} grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4`}>
            <label className="flex flex-col gap-1 text-sm font-medium lg:col-span-2">
              Buscar
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Número, nome ou cidade"
                className={`${campo} h-10 font-normal`}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Situação
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${campo} h-10 font-normal`}>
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
              <select value={tipologia} onChange={(e) => setTipologia(e.target.value)} className={`${campo} h-10 font-normal`}>
                <option value="">Todas</option>
                {tipologias.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-3 lg:col-span-4">
              <p aria-live="polite" className="text-sm text-muted">
                {filtradas.length} de {todas.length} obras
              </p>
              <p aria-live="polite" className="text-sm text-muted">
                {marcadas.length} marcadas para comparar (de {MINIMO_COMPARACAO} a {MAXIMO_COMPARACAO})
              </p>
              {marcadas.length >= MINIMO_COMPARACAO ? (
                <Link href={`/obras/comparar?ids=${marcadas.join(",")}`} className={botao.primario}>
                  Comparar obras
                </Link>
              ) : (
                <button type="button" disabled className={botao.primario}>
                  Comparar obras
                </button>
              )}
              {marcadas.length > 0 ? (
                <button type="button" onClick={() => setMarcadas([])} className={botao.fantasma}>
                  Limpar seleção
                </button>
              ) : null}
            </div>
          </section>

          <TabelaRolavel rotulo="Obras da empresa">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <caption className="sr-only">Obras da empresa</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-10 w-10 px-3 font-medium"><span className="sr-only">Comparar</span></th>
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
                  <tr key={o.id} className="relative border-t border-border hover:bg-surface-muted focus-within:bg-surface-muted">
                    <td className="relative z-10 px-3 py-2">
                      <input
                        type="checkbox"
                        checked={marcadas.includes(o.id)}
                        disabled={cheio && !marcadas.includes(o.id)}
                        onChange={() => alternar(o.id)}
                        aria-label={`Comparar ${o.nome}`}
                        className="size-4 align-middle"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/obras/${o.id}`}
                        className="font-medium text-primary after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                      >
                        {o.nome}
                      </Link>
                    </td>
                    <td className="px-3 py-2"><Texto valor={o.tipologia === "não identificado" ? null : o.tipologia} /></td>
                    <td className="px-3 py-2">
                      {o.cidade || o.uf ? [o.cidade, o.uf].filter(Boolean).join("/") : <NaoIdentificado />}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{o.ano ?? <NaoIdentificado />}</td>
                    <td className="px-3 py-2 text-right">
                      <Valor valor={o.area_m2 === null ? null : Number(o.area_m2)} unidade="m²" casas={0} />
                    </td>
                    <td className="px-3 py-2">{STATUS[o.status] ?? o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaRolavel>
        </>
      )}
    </>
  );
}
