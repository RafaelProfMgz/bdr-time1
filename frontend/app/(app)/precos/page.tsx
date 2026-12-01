"use client";

import { FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AvisoPendentes, Cabecalho, Carregando, Moeda, Numero, OrigemImportada, OrigemValor, SeloRevisao, casasPara,
} from "@/components/historico/comum";
import { PainelPreco } from "@/components/historico/PainelPreco";
import { Alerta, botao, campo, card, Texto } from "@/components/ui";
import { consultarAcervo } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarData } from "@/lib/formato";
import type { PaginaPrecos, PrecoDetalhe } from "@/lib/historico";
import { TabelaRolavel } from "@/components/TabelaRolavel";

const POR_PAGINA = 50;

const CATEGORIAS: Record<string, string> = {
  material: "Material",
  mao_de_obra: "Mão de obra",
  equipamento: "Equipamento",
  verba: "Verba",
  eletromecanica: "Eletromecânica",
};

function ImportarTabela() {
  return (
    <Link href="/precos/importar" className={botao.secundario}>
      <FileSpreadsheet aria-hidden="true" className="size-4" />
      Importar tabela de preços
    </Link>
  );
}

export default function Precos() {
  const empresa = empresaAtiva(useSessao());
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [categoria, setCategoria] = useState("");
  const [pagina, setPagina] = useState(0);
  const [dados, setDados] = useState<PaginaPrecos | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<number | null>(null);

  function aoRevisar(revisado: PrecoDetalhe) {
    setDados((d) =>
      d
        ? {
            ...d,
            itens: d.itens.map((p) =>
              p.id === revisado.id
                ? { ...p, status: revisado.status, descricao: revisado.descricao, unidade: revisado.unidade,
                    preco_unitario: revisado.preco_unitario, centro_custo_codigo: revisado.centro_custo_codigo }
                : p,
            ),
          }
        : d,
    );
  }

  useEffect(() => {
    if (!empresa) return;
    const abortar = new AbortController();
    const parametros = new URLSearchParams({ limite: String(POR_PAGINA), deslocamento: String(pagina * POR_PAGINA) });
    if (termo) parametros.set("busca", termo);
    if (categoria) parametros.set("categoria", categoria);
    consultarAcervo<PaginaPrecos>(empresa.id, `/precos?${parametros}`, abortar.signal)
      .then((d) => {
        if (!abortar.signal.aborted) {
          setDados(d);
          setErro(null);
        }
      })
      .catch((e: unknown) => {
        if (!abortar.signal.aborted) setErro(e instanceof Error ? e.message : "Tabela de preços indisponível.");
      });
    return () => abortar.abort();
  }, [empresa, termo, categoria, pagina]);

  const paginas = dados ? Math.ceil(dados.total / POR_PAGINA) : 0;

  return (
    <>
      <title>Tabela de preços | TRAÇO</title>
      <Cabecalho
        titulo="Tabela de preços"
        descricao="Preços unitários usados em orçamentos (com a planilha de origem) e preços cadastrados por fornecedor. Referência histórica: confira a data antes de usar."
        acoes={empresa ? <ImportarTabela /> : null}
      />

      <form
        className={`${card} grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_14rem_auto] sm:items-end`}
        onSubmit={(e) => {
          e.preventDefault();
          setPagina(0);
          setTermo(busca.trim());
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-medium">
          Buscar item ou centro de custo
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Ex.: aço CA-50, carpinteiro, 601"
            className={`${campo} h-10 font-normal`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Categoria
          <select
            value={categoria}
            onChange={(e) => {
              setPagina(0);
              setCategoria(e.target.value);
            }}
            className={`${campo} h-10 font-normal`}
          >
            <option value="">Todas</option>
            {Object.entries(CATEGORIAS).map(([v, r]) => (
              <option key={v} value={v}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={botao.secundario}>
          Buscar
        </button>
      </form>

      {!empresa ? null : erro ? (
        <Alerta tom="danger" titulo="Tabela de preços indisponível">
          {erro}
        </Alerta>
      ) : !dados ? (
        <Carregando rotulo="Carregando preços…" />
      ) : dados.total === 0 ? (
        termo || categoria ? (
          <p className={`${card} p-6 text-muted`}>Nenhum preço com esses filtros.</p>
        ) : (
          <div className={`${card} flex flex-col items-start gap-3 p-6`}>
            <p className="text-muted">Nenhum preço importado nesta empresa. Importe uma tabela de preços em CSV ou Excel.</p>
            <ImportarTabela />
          </div>
        )
      ) : (
        <>
          <AvisoPendentes quantidade={dados.itens.filter((p) => p.status === "pendente").length} />
          <p aria-live="polite" className="text-sm text-muted">
            {dados.total} preços
          </p>
          <TabelaRolavel rotulo="Tabela de preços">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <caption className="sr-only">Tabela de preços</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-10 px-3 font-medium">Item</th>
                  <th scope="col" className="h-10 px-3 font-medium">Categoria</th>
                  <th scope="col" className="h-10 px-3 font-medium">CC</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Preço unitário</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Qtd no orçamento</th>
                  <th scope="col" className="h-10 px-3 font-medium">Fonte</th>
                  <th scope="col" className="h-10 px-3 font-medium">Revisão</th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.map((p, i) => (
                  <tr key={`${p.fonte}-${p.origem?.linha ?? i}-${p.descricao}-${p.vigente_desde ?? ""}`} className="border-t border-border align-top">
                    <td className="px-3 py-1.5">
                      {p.id !== null ? (
                        <button
                          type="button"
                          onClick={() => setAberto(p.id)}
                          className="text-left font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          {p.descricao}
                        </button>
                      ) : (
                        p.descricao
                      )}
                      {p.unidade ? <span className="text-muted"> ({p.unidade})</span> : null}
                    </td>
                    <td className="px-3 py-1.5"><Texto valor={p.categoria ? (CATEGORIAS[p.categoria] ?? p.categoria) : null} /></td>
                    <td className="px-3 py-1.5 font-mono text-xs">{p.centro_custo_codigo ?? ""}</td>
                    <td className="px-3 py-1.5 text-right"><Moeda valor={p.preco_unitario} /></td>
                    <td className="px-3 py-1.5 text-right">
                      {p.fonte === "planilha" ? <Numero valor={p.quantidade} casas={casasPara(p.quantidade)} /> : null}
                    </td>
                    <td className="px-3 py-1.5">
                      {p.origem ? (
                        <OrigemValor origem={p.origem} />
                      ) : p.importacao ? (
                        <OrigemImportada origem={p.importacao} />
                      ) : (
                        <span className="text-xs text-muted">
                          {p.fornecedor} · desde {p.vigente_desde ? formatarData(p.vigente_desde) : "data não identificada"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      {p.status ? <SeloRevisao status={p.status} /> : <span className="text-xs text-muted">cadastro</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaRolavel>
          <p className="text-xs text-muted">
            Clique no item da planilha para ver a linha de origem e revisar (aprovar, corrigir ou rejeitar). Preços de
            fornecedor são cadastro e não passam por revisão.
          </p>
          {paginas > 1 ? (
            <nav aria-label="Páginas da tabela de preços" className="flex items-center gap-2">
              <button type="button" className={botao.pequeno} disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>
                Anterior
              </button>
              <span className="text-sm tabular-nums">
                Página {pagina + 1} de {paginas}
              </span>
              <button type="button" className={botao.pequeno} disabled={pagina + 1 >= paginas} onClick={() => setPagina((p) => p + 1)}>
                Próxima
              </button>
            </nav>
          ) : null}
        </>
      )}
      {empresa ? (
        <PainelPreco empresa={empresa.id} precoId={aberto} aoFechar={() => setAberto(null)} aoRevisar={aoRevisar} />
      ) : null}
    </>
  );
}
