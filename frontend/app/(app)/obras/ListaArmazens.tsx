"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AvisoPendentes, Carregando, Numero, SeloRevisao, casasPara } from "@/components/historico/comum";
import { Alerta, botao, campo, card, NaoIdentificado, Texto } from "@/components/ui";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import { rotas } from "@/lib/rotas";
import { useConsultaAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { normalizar, num, type ArmazemResumo } from "@/lib/historico";
import { TabelaRolavel } from "@/components/TabelaRolavel";

type Ordem = "ano" | "capacidade" | "area" | "vao";

const ROTULO_ORDEM: Record<Ordem, string> = {
  ano: "Ano (mais recente)",
  capacidade: "Capacidade (maior)",
  area: "Área (maior)",
  vao: "Vão (maior)",
};

function distintos(lista: ArmazemResumo[], campoTexto: "tipo" | "produto" | "tipo_estaca"): string[] {
  return [...new Set(lista.map((a) => a[campoTexto]).filter((v): v is string => Boolean(v)))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
}

export function ListaArmazens() {
  const empresa = empresaAtiva(useSessao());
  const selecionado = useParametrosUrl().ler("id");
  const consulta = useConsultaAcervo<ArmazemResumo[]>(empresa?.id, "/armazens");
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState("");
  const [produto, setProduto] = useState("");
  const [estaca, setEstaca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>("ano");

  const todos = useMemo(() => (consulta && "dados" in consulta ? consulta.dados : []), [consulta]);
  const filtrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    const lista = todos.filter(
      (a) =>
        (!termo || normalizar(`${a.obra_referencia} ${a.obra_nome ?? ""} ${a.projeto ?? ""}`).includes(termo)) &&
        (!tipo || a.tipo === tipo) &&
        (!produto || a.produto === produto) &&
        (!estaca || a.tipo_estaca === estaca),
    );
    const chave = (a: ArmazemResumo) => (ordem === "ano" ? a.ano : num(a[ordem])) ?? -Infinity;
    return [...lista].sort((a, b) => chave(b) - chave(a));
  }, [todos, busca, tipo, produto, estaca, ordem]);

  return (
    <>
      {!empresa ? null : !consulta ? (
        <Carregando rotulo="Carregando armazéns…" />
      ) : "erro" in consulta ? (
        <Alerta tom="danger" titulo="Armazéns indisponíveis">
          {consulta.erro}
        </Alerta>
      ) : todos.length === 0 ? (
        <p className={`${card} p-6 text-muted`}>
          Nenhum armazém importado nesta empresa. Importe a planilha com a aba &quot;Armazéns Graneleiros&quot;.
        </p>
      ) : (
        <>
          <AvisoPendentes quantidade={todos.filter((a) => a.status === "pendente").length} />
          <section aria-label="Filtros" className={`${card} grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5`}>
            <label className="flex flex-col gap-1 text-sm font-medium lg:col-span-2">
              Buscar obra ou projeto
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Ex.: número da obra ou cliente"
                className={`${campo} h-11 font-normal`}
              />
            </label>
            <Filtro rotulo="Tipo" valor={tipo} aoMudar={setTipo} opcoes={distintos(todos, "tipo")} />
            <Filtro rotulo="Produto" valor={produto} aoMudar={setProduto} opcoes={distintos(todos, "produto")} />
            <Filtro rotulo="Estaca" valor={estaca} aoMudar={setEstaca} opcoes={distintos(todos, "tipo_estaca")} />
            <label className="flex flex-col gap-1 text-sm font-medium">
              Ordenar por
              <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} className={`${campo} h-11 font-normal`}>
                {(Object.keys(ROTULO_ORDEM) as Ordem[]).map((o) => (
                  <option key={o} value={o}>
                    {ROTULO_ORDEM[o]}
                  </option>
                ))}
              </select>
            </label>
            <p aria-live="polite" className="self-end text-sm text-muted lg:col-span-4">
              {filtrados.length} de {todos.length} armazéns
            </p>
          </section>

          {filtrados.length === 0 ? (
            <div className={`${card} flex flex-col items-start gap-3 p-6`}>
              <p className="text-muted">Nenhum armazém com esses filtros.</p>
              <button
                type="button"
                onClick={() => {
                  setBusca("");
                  setTipo("");
                  setProduto("");
                  setEstaca("");
                }}
                className={botao.secundario}
              >
                Limpar filtros
              </button>
            </div>
          ) : null}

          <ul className="flex flex-col gap-2 md:hidden" aria-label="Armazéns graneleiros">
            {filtrados.map((a) => (
              <li key={a.id}>
                <Link
                  href={rotas.obras({ aba: "armazens", id: a.id })}
                  scroll={false}
                  className={`${card} flex min-h-12 flex-col gap-1 p-3 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${String(a.id) === selecionado ? "border-primary bg-primary-soft" : ""}`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-primary wrap-anywhere">{a.obra_referencia}</span>
                    <SeloRevisao status={a.status} />
                  </span>
                  <span className="text-sm text-muted">
                    {[a.projeto ? `Projeto ${a.projeto}` : null, a.ano].filter(Boolean).join(" · ") || <NaoIdentificado />}
                  </span>
                  <span className="text-sm">
                    <Texto valor={a.tipo} /> <span className="text-muted">·</span> <Texto valor={a.produto} />
                  </span>
                  <dl className="mt-1 grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted">Área</dt>
                      <dd><Numero valor={a.area} casas={casasPara(a.area)} /></dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Capacidade</dt>
                      <dd><Numero valor={a.capacidade} casas={0} /></dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Aço AZ/m²</dt>
                      <dd><Numero valor={a.taxa_aco_m2} casas={2} /></dd>
                    </div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>

          <div className="hidden md:block">
          <TabelaRolavel rotulo="Armazéns graneleiros do histórico">
            <table className="w-full min-w-[64rem] text-left text-sm">
              <caption className="sr-only">Armazéns graneleiros do histórico</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  {["Obra", "Ano", "Tipo", "Produto", "Vão", "Comp", "Área", "Capacidade", "Estaca", "Peso aço total", "Tx aço AZ/m²", "Revisão"].map(
                    (c, i) => (
                      <th key={c} scope="col" className={`h-10 px-3 font-medium ${i > 3 && i !== 8 && i !== 11 ? "text-right" : ""}`}>
                        {c}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {filtrados.map((a) => (
                  <tr
                    key={a.id}
                    aria-selected={String(a.id) === selecionado ? true : undefined}
                    className={`relative border-t border-border transition-colors duration-150 hover:bg-surface-muted focus-within:bg-surface-muted ${String(a.id) === selecionado ? "bg-primary-soft" : ""}`}
                  >
                    <td className="px-3 py-2">
                      <Link
                        href={rotas.obras({ aba: "armazens", id: a.id })}
                        scroll={false}
                        className="font-medium text-primary after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      >
                        {a.obra_referencia}
                      </Link>
                      {a.projeto ? <span className="block text-xs text-muted">Projeto {a.projeto}</span> : null}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{a.ano ?? <NaoIdentificado />}</td>
                    <td className="px-3 py-2"><Texto valor={a.tipo} /></td>
                    <td className="px-3 py-2"><Texto valor={a.produto} /></td>
                    <td className="px-3 py-2 text-right"><Numero valor={a.vao} casas={casasPara(a.vao)} /></td>
                    <td className="px-3 py-2 text-right"><Numero valor={a.comprimento} casas={casasPara(a.comprimento)} /></td>
                    <td className="px-3 py-2 text-right"><Numero valor={a.area} casas={casasPara(a.area)} /></td>
                    <td className="px-3 py-2 text-right"><Numero valor={a.capacidade} casas={0} /></td>
                    <td className="px-3 py-2"><Texto valor={a.tipo_estaca} /></td>
                    <td className="px-3 py-2 text-right"><Numero valor={a.peso_aco_total} casas={0} /></td>
                    <td className="px-3 py-2 text-right"><Numero valor={a.taxa_aco_m2} casas={2} /></td>
                    <td className="px-3 py-2"><SeloRevisao status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaRolavel>
          </div>
          <p className="text-xs text-muted">
            Medidas como estão na planilha de origem, sem unidade presumida. Abra o armazém para ver os parâmetros de
            estacas, blocos, pilares, placas, túnel, telhas, estrutura metálica e demais grupos, cada um com a origem.
          </p>
        </>
      )}
    </>
  );
}

function Filtro({
  rotulo,
  valor,
  aoMudar,
  opcoes,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  opcoes: string[];
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {rotulo}
      <select value={valor} onChange={(e) => aoMudar(e.target.value)} className={`${campo} h-11 font-normal`}>
        <option value="">Todos</option>
        {opcoes.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}
