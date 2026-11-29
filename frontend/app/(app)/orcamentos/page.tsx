"use client";

import Link from "next/link";
import { useId, useMemo, useState, ViewTransition } from "react";
import { Carregando } from "@/components/Carregando";
import { ErroComRetentativa } from "@/components/ErroComRetentativa";
import { Skeleton } from "@/components/shadcn/skeleton";
import { botao, campo, card, SeloSituacao, Texto, Valor } from "@/components/ui";
import {
  rotuloStatus,
  useConsultaAcervo,
  type ObraDeReferenciaDoAcervo,
  type OrcamentoDoAcervo,
  type OrcamentosRecentes,
} from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarData, formatarMoeda, formatarNumero } from "@/lib/formato";

const SITUACOES = ["rascunho", "validado", "enviado", "aprovado", "recusado"] as const;
const ABERTAS = new Set(["rascunho", "validado", "enviado"]);
const POR_PAGINA = 20;

type Ordem = "recentes" | "antigos" | "maior-total" | "titulo";
const ORDENS: { valor: Ordem; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Mais recentes" },
  { valor: "antigos", rotulo: "Mais antigos" },
  { valor: "maior-total", rotulo: "Maior total" },
  { valor: "titulo", rotulo: "Título (A–Z)" },
];

const numero = (valor: string | null) => (valor === null ? null : Number(valor));

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
}

function ordenar(lista: OrcamentoDoAcervo[], ordem: Ordem) {
  const copia = [...lista];
  if (ordem === "antigos") return copia.sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  if (ordem === "titulo") return copia.sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"));
  if (ordem === "maior-total") {
    // Sem total (custo incompleto) vai para o fim: não é zero, é não identificado.
    return copia.sort((a, b) => (numero(b.total) ?? -Infinity) - (numero(a.total) ?? -Infinity));
  }
  return copia.sort((a, b) => b.criado_em.localeCompare(a.criado_em));
}

export default function Orcamentos() {
  const empresa = empresaAtiva(useSessao());
  const orcamentos = useConsultaAcervo<OrcamentosRecentes>(empresa?.id, "/orcamentos?limite=500");
  const referencias = useConsultaAcervo<ObraDeReferenciaDoAcervo[]>(empresa?.id, "/referencias");

  return (
    <ViewTransition
      enter={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      exit={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      default="none"
    >
      <>
      <title>Orçamentos | Traço</title>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Orçamentos</h1>
          <p className="mt-1 text-muted">
            {empresa ? <>Orçamentos montados a partir do acervo de <strong className="font-medium text-foreground">{empresa.nome}</strong>.</> : "Entre numa empresa para ver os orçamentos."}
          </p>
        </div>
        <Link href="/projetar" className={botao.primario}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Novo orçamento
        </Link>
      </header>

      {!empresa ? null : !orcamentos ? (
        <CarregamentoOrcamentos />
      ) : "erro" in orcamentos ? (
        <ErroComRetentativa
          titulo="Orçamentos indisponíveis"
          mensagem={orcamentos.erro}
          aoTentarNovamente={orcamentos.recarregar}
        />
      ) : orcamentos.dados.orcamentos.length === 0 ? (
        <section className={`${card} flex flex-col items-start gap-3 p-6`}>
          <h2 className="text-base font-semibold">Nenhum orçamento ainda</h2>
          <p className="max-w-prose text-muted">
            Em <strong className="font-medium text-foreground">Planejar</strong>, descreva o pedido do cliente: o Traço
            encontra obras semelhantes no acervo e sugere os materiais para o primeiro orçamento.
          </p>
          <Link href="/projetar" className={botao.primario}>Planejar o primeiro orçamento</Link>
        </section>
      ) : (
        <ListaDeOrcamentos lista={orcamentos.dados.orcamentos} podeVerPrecos={orcamentos.dados.pode_ver_precos} />
      )}

      {empresa ? (
        <section aria-labelledby="titulo-obras" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="titulo-obras" className="text-xl font-semibold">Obras recentes no acervo</h2>
            <p className="text-xs text-muted">Referências revisadas que o Planejar usa na comparação.</p>
          </div>
          {!referencias ? (
            <CarregamentoObras />
          ) : "erro" in referencias ? (
            <ErroComRetentativa
              titulo="Obras indisponíveis"
              mensagem={referencias.erro}
              aoTentarNovamente={referencias.recarregar}
            />
          ) : referencias.dados.length === 0 ? (
            <p className="text-muted">Nenhuma obra cadastrada nesta empresa.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[...referencias.dados].sort((a, b) => (b.ano ?? 0) - (a.ano ?? 0)).slice(0, 6).map((o) => (
                <li key={o.id} className={`${card} relative p-4 transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-border-input`}>
                  <Link href={`/obras/${o.id}`} className="text-base font-semibold text-primary after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
                    {o.nome}
                  </Link>
                  <p className="mt-1 text-xs text-muted">
                    {o.tipologia} · {o.ano ?? "ano não identificado"} · {rotuloStatus(o.status)}
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1">
                    <dt className="text-muted">Área</dt>
                    <dd className="text-right"><Valor valor={numero(o.area_m2)} unidade="m²" /></dd>
                    <dt className="text-muted">Capacidade</dt>
                    <dd className="text-right"><Valor valor={numero(o.capacidade)} unidade="t" casas={0} /></dd>
                    <dt className="text-muted">Fundação</dt>
                    <dd className="text-right"><Texto valor={o.fundacao} /></dd>
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      </>
    </ViewTransition>
  );
}

function CarregamentoOrcamentos() {
  return (
    <Carregando rotulo="Carregando orçamentos…" className="flex flex-col gap-4">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, indice) => (
          <div key={indice} className={`${card} space-y-3 p-4`}>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-3 w-32 max-w-full" />
          </div>
        ))}
      </section>
      <div className={`${card} hidden overflow-hidden md:block`}>
        <div className="grid grid-cols-6 gap-4 border-b border-border bg-surface-muted px-4 py-3">
          {Array.from({ length: 6 }, (_, indice) => <Skeleton key={indice} className="h-3 w-full" />)}
        </div>
        {Array.from({ length: 5 }, (_, linha) => (
          <div key={linha} className="grid grid-cols-6 gap-4 border-t border-border px-4 py-4 first:border-t-0">
            {Array.from({ length: 6 }, (_, coluna) => (
              <Skeleton key={coluna} className={coluna === 0 ? "h-5 w-full" : "h-4 w-3/4"} />
            ))}
          </div>
        ))}
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {Array.from({ length: 3 }, (_, indice) => (
          <li key={indice} className={`${card} space-y-3 p-4`}>
            <div className="flex justify-between gap-3">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-16 w-full" />
          </li>
        ))}
      </ul>
    </Carregando>
  );
}

function CarregamentoObras() {
  return (
    <Carregando rotulo="Carregando obras…">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, indice) => (
          <li key={indice} className={`${card} space-y-3 p-4`}>
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-3 w-2/3" />
            <div className="grid grid-cols-2 gap-2">
              {Array.from({ length: 6 }, (_, linha) => <Skeleton key={linha} className="h-4 w-full" />)}
            </div>
          </li>
        ))}
      </ul>
    </Carregando>
  );
}

function ListaDeOrcamentos({ lista, podeVerPrecos }: { lista: OrcamentoDoAcervo[]; podeVerPrecos: boolean }) {
  const idBusca = useId();
  const idOrdem = useId();
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<string | null>(null);
  const [ordem, setOrdem] = useState<Ordem>("recentes");
  const [quantos, setQuantos] = useState(POR_PAGINA);

  const contagem = useMemo(() => {
    const c = new Map<string, number>();
    for (const o of lista) c.set(o.status, (c.get(o.status) ?? 0) + 1);
    return c;
  }, [lista]);

  const aprovados = contagem.get("aprovado") ?? 0;
  const recusados = contagem.get("recusado") ?? 0;
  const abertos = lista.filter((o) => ABERTAS.has(o.status)).length;
  const conversao = aprovados + recusados ? aprovados / (aprovados + recusados) : null;

  const filtrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    const lista2 = lista.filter((o) =>
      (!situacao || o.status === situacao)
      && (!termo || normalizar([o.titulo, o.codigo, o.cliente ?? "", o.autor ?? ""].join(" ")).includes(termo)),
    );
    return ordenar(lista2, ordem);
  }, [lista, busca, situacao, ordem]);

  const visiveis = filtrados.slice(0, quantos);
  const filtrando = Boolean(busca.trim() || situacao);

  function limpar() {
    setBusca("");
    setSituacao(null);
    setQuantos(POR_PAGINA);
  }

  return (
    <>
      <section aria-label="Resumo dos orçamentos" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Resumo titulo="Orçamentos" valor={formatarNumero(lista.length, 0)} detalhe={lista.length >= 500 ? "500 mais recentes" : "no total"} />
        <Resumo titulo="Em aberto" valor={formatarNumero(abertos, 0)} detalhe="rascunho, validado ou enviado" />
        <Resumo titulo="Aprovados" valor={formatarNumero(aprovados, 0)} detalhe={`${formatarNumero(recusados, 0)} recusados`} />
        <Resumo
          titulo="Conversão"
          valor={conversao === null ? "não identificado" : `${formatarNumero(conversao * 100, 1)}%`}
          detalhe="aprovados ÷ (aprovados + recusados)"
        />
      </section>

      <section aria-labelledby="titulo-lista" className="flex flex-col gap-4">
        <h2 id="titulo-lista" className="sr-only">Lista de orçamentos</h2>

        <div className={`${card} flex flex-col gap-4 p-4`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-1">
              <label htmlFor={idBusca} className="text-xs font-medium">Buscar</label>
              <div className="relative">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted">
                  <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  id={idBusca}
                  type="search"
                  value={busca}
                  onChange={(e) => { setBusca(e.target.value); setQuantos(POR_PAGINA); }}
                  placeholder="Título, código, cliente ou autor"
                  className={`${campo} h-10 w-full pl-9`}
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={idOrdem} className="text-xs font-medium">Ordenar por</label>
              <select id={idOrdem} value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} className={`${campo} h-10 sm:w-48`}>
                {ORDENS.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </select>
            </div>
          </div>

          <div role="group" aria-label="Filtrar por situação" className="flex flex-wrap gap-2">
            <Filtro ativo={situacao === null} onClick={() => { setSituacao(null); setQuantos(POR_PAGINA); }} rotulo="Todas" total={lista.length} />
            {SITUACOES.filter((s) => contagem.has(s)).map((s) => (
              <Filtro key={s} ativo={situacao === s} onClick={() => { setSituacao(situacao === s ? null : s); setQuantos(POR_PAGINA); }} rotulo={rotuloStatus(s)} total={contagem.get(s) ?? 0} />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" aria-live="polite" className="text-sm text-muted">
            {filtrados.length === lista.length
              ? `${formatarNumero(lista.length, 0)} orçamentos`
              : `${formatarNumero(filtrados.length, 0)} de ${formatarNumero(lista.length, 0)} orçamentos`}
          </p>
          {filtrando ? <button type="button" onClick={limpar} className={botao.fantasma}>Limpar filtros</button> : null}
        </div>

        {filtrados.length === 0 ? (
          <div className={`${card} flex flex-col items-start gap-2 p-6`}>
            <p className="font-semibold">Nenhum orçamento com esses filtros</p>
            <p className="text-muted">Mude a busca ou a situação selecionada.</p>
            <button type="button" onClick={limpar} className={botao.secundario}>Limpar filtros</button>
          </div>
        ) : (
          <>
            {/* Tela larga: tabela */}
            <div className={`${card} hidden overflow-x-auto md:block`}>
              <table className="w-full text-left">
                <caption className="sr-only">Orçamentos da empresa, {ORDENS.find((o) => o.valor === ordem)?.rotulo.toLowerCase()}</caption>
                <thead className="border-b border-border bg-surface-muted text-xs tracking-wide text-muted uppercase">
                  <tr>
                    <th scope="col" className="h-10 px-4 font-medium">Orçamento</th>
                    <th scope="col" className="h-10 px-4 font-medium">Cliente</th>
                    <th scope="col" className="h-10 px-4 font-medium">Situação</th>
                    <th scope="col" className="h-10 px-4 text-right font-medium">Itens</th>
                    {podeVerPrecos ? <th scope="col" className="h-10 px-4 text-right font-medium">Total</th> : null}
                    <th scope="col" className="h-10 px-4 font-medium">Criado em</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((o) => (
                    <tr key={o.id} className="relative border-t border-border first:border-t-0 hover:bg-surface-muted focus-within:bg-surface-muted">
                      <td className="max-w-80 px-4 py-3">
                        <Link href={`/orcamentos/${o.id}`} transitionTypes={["nav-forward"]} className="font-medium text-primary after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
                          {o.titulo}
                        </Link>
                        <p className="mt-0.5 font-mono text-xs text-muted">
                          {o.codigo}
                          {o.autor ? <span className="font-sans"> · {o.autor}</span> : null}
                        </p>
                      </td>
                      <td className="px-4 py-3">{o.cliente ?? <span className="text-muted">não informado</span>}</td>
                      <td className="px-4 py-3"><SeloSituacao status={o.status} rotulo={rotuloStatus(o.status)} /></td>
                      <td className="px-4 py-3 text-right">
                        <span className="tabular-nums">{o.n_itens}</span>
                        {o.itens_sem_custo ? <p className="text-xs text-warning">{o.itens_sem_custo} sem custo</p> : null}
                      </td>
                      {podeVerPrecos ? (
                        <td className="px-4 py-3 text-right tabular-nums">
                          {o.total === null ? <span className="font-sans text-xs text-muted">custo incompleto</span> : formatarMoeda(Number(o.total))}
                        </td>
                      ) : null}
                      <td className="px-4 py-3 whitespace-nowrap text-muted">
                        <time dateTime={o.criado_em}>{formatarData(o.criado_em)}</time>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Celular: cartões */}
            <ul className="flex flex-col gap-3 md:hidden">
              {visiveis.map((o) => (
                <li key={o.id} className={`${card} relative flex flex-col gap-2 p-4 focus-within:ring-2 focus-within:ring-ring`}>
                  <div className="flex items-start justify-between gap-3">
                    <Link href={`/orcamentos/${o.id}`} transitionTypes={["nav-forward"]} className="font-medium text-primary after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
                      {o.titulo}
                    </Link>
                    <SeloSituacao status={o.status} rotulo={rotuloStatus(o.status)} />
                  </div>
                  <p className="font-mono text-xs text-muted">{o.codigo}</p>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                    <dt className="text-muted">Cliente</dt>
                    <dd className="text-right">{o.cliente ?? "não informado"}</dd>
                    <dt className="text-muted">Itens</dt>
                    <dd className="text-right tabular-nums">
                      {o.n_itens}
                      {o.itens_sem_custo ? <span className="font-sans text-xs text-warning"> ({o.itens_sem_custo} sem custo)</span> : null}
                    </dd>
                    {podeVerPrecos ? (
                      <>
                        <dt className="text-muted">Total</dt>
                        <dd className="text-right tabular-nums">
                          {o.total === null ? <span className="font-sans text-xs text-muted">custo incompleto</span> : formatarMoeda(Number(o.total))}
                        </dd>
                      </>
                    ) : null}
                    <dt className="text-muted">Criado em</dt>
                    <dd className="text-right"><time dateTime={o.criado_em}>{formatarData(o.criado_em)}</time></dd>
                  </dl>
                </li>
              ))}
            </ul>

            {filtrados.length > quantos ? (
              <button type="button" onClick={() => setQuantos((q) => q + POR_PAGINA)} className={`${botao.secundario} self-center`}>
                {filtrados.length - quantos > POR_PAGINA
                  ? `Mostrar mais ${POR_PAGINA} (restam ${filtrados.length - quantos})`
                  : `Mostrar os últimos ${filtrados.length - quantos}`}
              </button>
            ) : null}
          </>
        )}
      </section>
    </>
  );
}

function Resumo({ titulo, valor, detalhe }: { titulo: string; valor: string; detalhe: string }) {
  return (
    <div className={`${card} p-4`}>
      <p className="text-xs font-medium tracking-wide text-muted uppercase">{titulo}</p>
      <p className="mt-1 tabular-nums text-2xl font-semibold tabular-nums">{valor}</p>
      <p className="mt-0.5 text-xs text-muted">{detalhe}</p>
    </div>
  );
}

function Filtro({ ativo, onClick, rotulo, total }: { ativo: boolean; onClick: () => void; rotulo: string; total: number }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={`inline-flex h-8 items-center gap-2 rounded-full border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${ativo ? "border-primary bg-primary text-primary-foreground" : "border-border-input bg-surface hover:bg-surface-muted"}`}
    >
      {rotulo}
      <span className={`font-mono text-xs tabular-nums ${ativo ? "" : "text-muted"}`}>{total}</span>
    </button>
  );
}
