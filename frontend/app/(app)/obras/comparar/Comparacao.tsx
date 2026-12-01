"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Cabecalho, Carregando } from "@/components/historico/comum";
import { Alerta, AvisoHistorico, botao, campo, card, NaoIdentificado, Texto, Valor } from "@/components/ui";
import { useConsultaAcervo, type ObraDoAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import {
  agruparItens,
  diferencaPct,
  lerIds,
  MAXIMO_COMPARACAO,
  MINIMO_COMPARACAO,
  obrasComItem,
  situacaoDoCampo,
  situacaoDoItem,
  type SituacaoDoCampo,
} from "@/lib/comparacao";
import { casasDaUnidade, formatarNumero } from "@/lib/formato";
import { obterObra } from "@/lib/servico";
import type { Obra } from "@/lib/tipos";
import { TabelaRolavel } from "@/components/TabelaRolavel";

type Carregada = { id: string; obra: Obra | null; erro?: string };
type Consulta = { chave: string; obras: Carregada[] };

const ROTULO_SITUACAO: Record<SituacaoDoCampo, string> = {
  iguais: "Iguais",
  diferem: "Diferem",
  incompleto: "Dado ausente em alguma obra",
  ausente: "Não identificado",
};

function SeloSituacaoDoCampo({ situacao }: { situacao: SituacaoDoCampo }) {
  const tom =
    situacao === "diferem"
      ? "bg-warning-bg text-warning"
      : situacao === "iguais"
        ? "bg-success/10 text-success"
        : "border border-dashed border-border-input text-muted";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${tom}`}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {ROTULO_SITUACAO[situacao]}
    </span>
  );
}

type Campo = {
  rotulo: string;
  /** Valor comparável (texto ou número); nulo = não identificado. */
  valor: (o: Obra) => string | number | null;
  mostrar: (o: Obra) => ReactNode;
  numerico?: boolean;
};

const texto = (v: string | null) => (v && v !== "não identificado" ? v : null);

const CAMPOS: Campo[] = [
  { rotulo: "Tipologia", valor: (o) => texto(o.tipologia), mostrar: (o) => <Texto valor={texto(o.tipologia)} /> },
  {
    rotulo: "Localização",
    valor: (o) => (o.cidade || o.uf ? [o.cidade, o.uf].filter(Boolean).join("/") : null),
    mostrar: (o) => (o.cidade || o.uf ? [o.cidade, o.uf].filter(Boolean).join("/") : <NaoIdentificado />),
  },
  { rotulo: "Ano", valor: (o) => o.ano, mostrar: (o) => (o.ano === null ? <NaoIdentificado /> : <span className="tabular-nums">{o.ano}</span>), numerico: true },
  { rotulo: "Comprimento", valor: (o) => o.comprimento, mostrar: (o) => <Valor valor={o.comprimento} unidade="m" />, numerico: true },
  { rotulo: "Largura", valor: (o) => o.largura, mostrar: (o) => <Valor valor={o.largura} unidade="m" />, numerico: true },
  { rotulo: "Altura", valor: (o) => o.altura, mostrar: (o) => <Valor valor={o.altura} unidade="m" />, numerico: true },
  { rotulo: "Área construída", valor: (o) => o.area, mostrar: (o) => <Valor valor={o.area} unidade="m²" />, numerico: true },
  { rotulo: "Capacidade", valor: (o) => o.capacidade, mostrar: (o) => <Valor valor={o.capacidade} unidade="t" casas={0} />, numerico: true },
  { rotulo: "Fundação", valor: (o) => o.fundacao, mostrar: (o) => <Texto valor={o.fundacao} /> },
];

function Variacao({ valor, base, nomeBase }: { valor: number | null; base: number | null; nomeBase: string }) {
  const pct = diferencaPct(valor, base);
  if (pct === null || pct === 0) return null;
  return (
    <span className="block text-xs text-muted tabular-nums">
      {pct > 0 ? "+" : "−"}
      {formatarNumero(Math.abs(pct), 0)}% em relação a {nomeBase}
    </span>
  );
}

const celula = "px-3 py-2 align-top";

export function Comparacao() {
  const router = useRouter();
  const parametros = useSearchParams();
  const empresa = empresaAtiva(useSessao());
  const empresaId = empresa?.id;
  const ids = useMemo(() => lerIds(parametros.get("ids")), [parametros]);
  const chaveIds = ids.join(",");
  const lista = useConsultaAcervo<ObraDoAcervo[]>(empresaId, "/referencias");
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [escolha, setEscolha] = useState("");
  const [soComuns, setSoComuns] = useState(true);

  const chave = `${empresaId ?? ""}:${chaveIds}`;

  useEffect(() => {
    if (!empresaId || ids.length === 0) return;
    let ativo = true;
    Promise.all(
      ids.map((id): Promise<Carregada> =>
        obterObra(empresaId, id).then(
          (obra) => ({ id, obra }),
          (e: unknown) => ({ id, obra: null, erro: e instanceof Error ? e.message : "Erro ao carregar a obra." }),
        ),
      ),
    ).then((obras) => {
      if (ativo) setConsulta({ chave, obras });
    });
    return () => {
      ativo = false;
    };
  }, [chave, empresaId, ids]);

  const atual = consulta?.chave === chave ? consulta.obras : null;
  const todas = useMemo(() => (lista && "dados" in lista ? lista.dados : []), [lista]);
  const disponiveis = useMemo(
    () =>
      todas
        .filter((o) => !ids.includes(String(o.id)))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })),
    [todas, ids],
  );

  const irPara = (novos: string[]) => router.replace(novos.length ? `/obras/comparar?ids=${novos.join(",")}` : "/obras/comparar");
  const adicionar = () => {
    if (!escolha || ids.length >= MAXIMO_COMPARACAO) return;
    irPara([...ids, escolha]);
    setEscolha("");
  };

  const obras = useMemo(() => (atual ?? []).flatMap((c) => (c.obra ? [c.obra] : [])), [atual]);
  const itens = useMemo(() => agruparItens(obras), [obras]);
  const itensVisiveis = soComuns ? itens.filter((i) => obrasComItem(i) > 1) : itens;
  const podeComparar = obras.length >= MINIMO_COMPARACAO;

  return (
    <>
      <title>Comparar obras | TRAÇO</title>
      <Cabecalho
        titulo="Comparar obras"
        descricao={`Compare de ${MINIMO_COMPARACAO} a ${MAXIMO_COMPARACAO} obras lado a lado. Os dados que diferem entre elas ficam destacados; dado ausente aparece como não identificado.`}
      />
      <Link href="/obras" className="text-sm text-primary hover:underline">
        ← Voltar para obras
      </Link>

      {!empresaId ? null : (
        <section aria-label="Obras comparadas" className={`${card} flex flex-wrap items-end gap-3 p-4`}>
          <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm font-medium">
            Adicionar obra
            <select
              value={escolha}
              onChange={(e) => setEscolha(e.target.value)}
              disabled={ids.length >= MAXIMO_COMPARACAO || !lista || "erro" in lista}
              className={`${campo} h-10 font-normal disabled:opacity-50`}
            >
              <option value="">{ids.length >= MAXIMO_COMPARACAO ? `Limite de ${MAXIMO_COMPARACAO} obras` : "Escolha uma obra"}</option>
              {disponiveis.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nome}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={adicionar} disabled={!escolha} className={botao.secundario}>
            Adicionar
          </button>
          <p aria-live="polite" className="text-sm text-muted">
            {ids.length} de {MAXIMO_COMPARACAO} obras
          </p>
        </section>
      )}

      {lista && "erro" in lista ? (
        <Alerta tom="danger" titulo="Lista de obras indisponível">
          {lista.erro}
        </Alerta>
      ) : null}

      {ids.length === 0 ? (
        <p className={`${card} p-6 text-muted`}>
          Nenhuma obra escolhida. Selecione de {MINIMO_COMPARACAO} a {MAXIMO_COMPARACAO} obras acima ou marque-as na lista de{" "}
          <Link href="/obras" className="text-primary hover:underline">
            obras
          </Link>
          .
        </p>
      ) : !empresaId ? null : !atual ? (
        <Carregando rotulo="Carregando obras…" />
      ) : (
        <>
          <AvisoHistorico />
          {atual.some((c) => !c.obra) ? (
            <Alerta tom="danger" titulo="Algumas obras não puderam ser carregadas">
              <ul className="list-disc pl-5">
                {atual
                  .filter((c) => !c.obra)
                  .map((c) => (
                    <li key={c.id}>
                      Obra {c.id}: {c.erro}{" "}
                      <button type="button" onClick={() => irPara(ids.filter((i) => i !== c.id))} className="text-primary underline">
                        Remover
                      </button>
                    </li>
                  ))}
              </ul>
            </Alerta>
          ) : null}
          {!podeComparar ? (
            <p className={`${card} p-6 text-muted`}>Escolha pelo menos {MINIMO_COMPARACAO} obras para ver a comparação.</p>
          ) : (
            <>
              <TabelaRolavel rotulo="Comparação dos dados do projeto entre as obras escolhidas">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <caption className="sr-only">Comparação dos dados do projeto entre as obras escolhidas</caption>
                  <thead className="bg-surface-muted">
                    <tr>
                      <th scope="col" className="h-10 w-48 px-3 text-xs font-medium tracking-wide text-muted uppercase">
                        Dado
                      </th>
                      {obras.map((o) => (
                        <th key={o.id} scope="col" className="px-3 py-2 align-top">
                          <Link href={`/obras/${o.id}`} className="font-semibold text-primary hover:underline">
                            {o.nome}
                          </Link>
                          <button
                            type="button"
                            onClick={() => irPara(ids.filter((i) => i !== o.id))}
                            aria-label={`Remover ${o.nome} da comparação`}
                            className="mt-1 block text-xs font-normal text-muted underline hover:text-foreground"
                          >
                            Remover
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {CAMPOS.map((c) => {
                      const valores = obras.map(c.valor);
                      const situacao = situacaoDoCampo(valores);
                      const base = c.numerico ? (valores.find((v) => typeof v === "number") as number | undefined) : undefined;
                      const baseNome = base === undefined ? "" : obras[valores.findIndex((v) => v === base)].nome;
                      return (
                        <tr key={c.rotulo} className="border-t border-border">
                          <th scope="row" className={`${celula} font-medium`}>
                            {c.rotulo}
                            <span className="mt-1 block font-normal">
                              <SeloSituacaoDoCampo situacao={situacao} />
                            </span>
                          </th>
                          {obras.map((o, i) => (
                            <td key={o.id} className={`${celula} ${situacao === "diferem" ? "bg-warning-bg" : ""}`}>
                              {c.mostrar(o)}
                              {situacao === "diferem" && c.numerico && base !== undefined && valores[i] !== base ? (
                                <Variacao valor={valores[i] as number | null} base={base} nomeBase={baseNome} />
                              ) : null}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                    <tr className="border-t border-border">
                      <th scope="row" className={`${celula} font-medium`}>
                        Itens de planilha
                      </th>
                      {obras.map((o) => (
                        <td key={o.id} className={`${celula} tabular-nums`}>
                          {o.itens.length === 0 ? <NaoIdentificado /> : o.itens.length}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-t border-border">
                      <th scope="row" className={`${celula} font-medium`}>
                        Fonte
                      </th>
                      {obras.map((o) => (
                        <td key={o.id} className={`${celula} text-xs text-muted`}>
                          {o.arquivo ? <span className="font-mono">{o.arquivo}</span> : <NaoIdentificado />}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </TabelaRolavel>

              <section aria-labelledby="itens-comparados" className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="itens-comparados" className="text-xl font-semibold">
                    Itens de planilha ({itensVisiveis.length})
                  </h2>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={soComuns} onChange={(e) => setSoComuns(e.target.checked)} className="size-4" />
                    Só itens presentes em mais de uma obra
                  </label>
                </div>
                {itensVisiveis.length === 0 ? (
                  <p className={`${card} p-4 text-sm text-muted`}>
                    {itens.length === 0
                      ? "Nenhuma das obras tem itens de planilha com quantidade revisada."
                      : "Nenhum item aparece em mais de uma obra. Desmarque o filtro para ver todos."}
                  </p>
                ) : (
                  <TabelaRolavel rotulo="Quantidades dos itens de planilha por obra">
                    <table className="w-full min-w-[40rem] text-left text-sm">
                      <caption className="sr-only">Quantidades dos itens de planilha por obra</caption>
                      <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                        <tr>
                          <th scope="col" className="h-10 px-3 font-medium">Item</th>
                          {obras.map((o) => (
                            <th key={o.id} scope="col" className="px-3 font-medium">{o.nome}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {itensVisiveis.map((linha) => {
                          const situacao = situacaoDoItem(linha);
                          return (
                            <tr key={linha.chave} className="border-t border-border">
                              <th scope="row" className={`${celula} font-normal`}>
                                {linha.descricao}
                                {situacao === "diferem" ? (
                                  <span className="mt-1 block">
                                    <SeloSituacaoDoCampo situacao="diferem" />
                                  </span>
                                ) : null}
                              </th>
                              {linha.porObra.map((qs, i) => (
                                <td key={obras[i].id} className={`${celula} ${situacao === "diferem" ? "bg-warning-bg" : ""}`}>
                                  {qs.length === 0 ? (
                                    <span className="text-xs text-muted italic">sem este item na planilha</span>
                                  ) : (
                                    qs.map((q, k) => (
                                      <span key={k} className="block">
                                        <Valor valor={q.quantidade} unidade={linha.unidade} casas={casasDaUnidade(linha.unidade)} />
                                        <span className="block text-xs text-muted">
                                          aba {q.aba} · linha {q.linha}
                                        </span>
                                      </span>
                                    ))
                                  )}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </TabelaRolavel>
                )}
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}
