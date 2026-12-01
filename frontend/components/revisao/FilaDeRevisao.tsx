"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Cabecalho, Carregando } from "@/components/historico/comum";
import { Alerta, botao, campo, card } from "@/components/ui";
import { consultarAcervo } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { enderecoDaAba, type PaginaAbas } from "@/lib/revisao";
import { TabelaRolavel } from "@/components/TabelaRolavel";

const POR_PAGINA = 50;

/** Abas de planilhas com linhas pendentes, para revisar e aprovar uma aba por vez. */
export function FilaDeRevisao() {
  const empresa = empresaAtiva(useSessao());
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [pagina, setPagina] = useState(0);
  const [dados, setDados] = useState<PaginaAbas | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!empresa) return;
    const abortar = new AbortController();
    const parametros = new URLSearchParams({ limite: String(POR_PAGINA), deslocamento: String(pagina * POR_PAGINA) });
    if (termo) parametros.set("busca", termo);
    consultarAcervo<PaginaAbas>(empresa.id, `/revisao/abas?${parametros}`, abortar.signal)
      .then((d) => {
        if (!abortar.signal.aborted) {
          setDados(d);
          setErro(null);
        }
      })
      .catch((e: unknown) => {
        if (!abortar.signal.aborted) setErro(e instanceof Error ? e.message : "Fila de revisão indisponível.");
      });
    return () => abortar.abort();
  }, [empresa, termo, pagina]);

  const paginas = dados ? Math.ceil(dados.total / POR_PAGINA) : 0;

  return (
    <>
      <title>Revisão em lote | TRAÇO</title>
      <Cabecalho
        titulo="Revisão em lote"
        descricao="Abas de planilhas com linhas pendentes. Confira as linhas com alerta e uma amostra das demais e aprove a aba inteira: só então os valores entram no Planejar."
      />

      <form
        className={`${card} grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end`}
        onSubmit={(e) => {
          e.preventDefault();
          setPagina(0);
          setTermo(busca.trim());
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-medium">
          Buscar arquivo ou aba
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} className={`${campo} h-10 font-normal`} />
        </label>
        <button type="submit" className={botao.secundario}>
          Buscar
        </button>
      </form>

      {!empresa ? null : erro ? (
        <Alerta tom="danger" titulo="Fila de revisão indisponível">
          {erro}
        </Alerta>
      ) : !dados ? (
        <Carregando rotulo="Carregando a fila…" />
      ) : dados.total === 0 ? (
        <p className={`${card} p-6 text-muted`}>
          {termo ? "Nenhuma aba pendente com esse filtro." : "Nenhuma aba com linhas pendentes de revisão."}
        </p>
      ) : (
        <>
          <p aria-live="polite" className="text-sm text-muted">
            {dados.total} {dados.total === 1 ? "aba pendente" : "abas pendentes"}
          </p>
          <TabelaRolavel rotulo="Abas com linhas pendentes de revisão">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <caption className="sr-only">Abas com linhas pendentes de revisão</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-10 px-3 font-medium">Arquivo</th>
                  <th scope="col" className="h-10 px-3 font-medium">Aba</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Pendentes</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Com alerta</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Já revisadas</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Total</th>
                  <th scope="col" className="h-10 px-3 font-medium"><span className="sr-only">Ação</span></th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.map((a) => (
                  <tr key={`${a.documento_id}-${a.aba}`} className="border-t border-border align-top">
                    <td className="px-3 py-1.5 font-mono text-xs">{a.nome_arquivo}</td>
                    <td className="px-3 py-1.5 font-medium">{a.aba}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{a.pendentes}</td>
                    <td className={`px-3 py-1.5 text-right tabular-nums ${a.com_alerta ? "font-medium text-warning" : ""}`}>{a.com_alerta}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{a.aprovados + a.corrigidos + a.rejeitados}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{a.total}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Link href={enderecoDaAba(a.documento_id, a.aba)} className={botao.pequeno}>
                        Revisar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaRolavel>
          {paginas > 1 ? (
            <nav aria-label="Páginas da fila de revisão" className="flex items-center gap-2">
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
    </>
  );
}
