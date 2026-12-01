"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Cabecalho, Carregando } from "@/components/historico/comum";
import { Alerta, botao, campo, card } from "@/components/ui";
import { consultarAcervo } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import { RevisaoDaAba } from "@/components/revisao/RevisaoDaAba";
import { enderecoDaAba, type PaginaAbas } from "@/lib/revisao";
import { TabelaRolavel } from "@/components/TabelaRolavel";

const POR_PAGINA = 50;

/** Abas de planilhas com linhas pendentes, para revisar e aprovar uma aba por vez. */
export function FilaDeRevisao() {
  const { ler } = useParametrosUrl();
  const documento = ler("documento");
  const aba = ler("aba");
  if (documento || aba) return <RevisaoDaAba />;
  return <Fila />;
}

function Fila() {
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
  const somas = useMemo(
    () => ({
      pendentes: dados?.itens.reduce((t, a) => t + a.pendentes, 0) ?? 0,
      alertas: dados?.itens.reduce((t, a) => t + a.com_alerta, 0) ?? 0,
    }),
    [dados],
  );

  return (
    <>
      <title>Revisão em lote | TRAÇO</title>
      <Cabecalho
        titulo="Revisão em lote"
        descricao="Abas de planilhas com linhas pendentes. Confira as linhas com alerta e uma amostra das demais e aprove a aba inteira: só então os valores entram no Planejar."
      />

      <form role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => {
        e.preventDefault();
        setPagina(0);
        setTermo(busca.trim());
      }}>
        <label className="flex w-full flex-col gap-1 text-sm font-medium sm:max-w-md">
          Buscar arquivo ou aba
          <span className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} className={`${campo} h-10 w-full pl-9 font-normal`} />
          </span>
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
          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border bg-border text-sm sm:max-w-xl">
            <div className="bg-surface p-3">
              <dt className="text-xs text-muted">Abas pendentes</dt>
              <dd aria-live="polite" className="text-xl font-semibold tabular-nums">{dados.total}</dd>
            </div>
            <div className="bg-surface p-3">
              <dt className="text-xs text-muted">Linhas pendentes{paginas > 1 ? " (nesta página)" : ""}</dt>
              <dd className="text-xl font-semibold tabular-nums">{somas.pendentes}</dd>
            </div>
            <div className="bg-surface p-3">
              <dt className="text-xs text-muted">Com alerta{paginas > 1 ? " (nesta página)" : ""}</dt>
              <dd className={`text-xl font-semibold tabular-nums ${somas.alertas ? "text-warning" : ""}`}>{somas.alertas}</dd>
            </div>
          </dl>
          <TabelaRolavel rotulo="Abas com linhas pendentes de revisão">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <caption className="sr-only">Abas com linhas pendentes de revisão</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-10 px-3 font-medium">Arquivo</th>
                  <th scope="col" className="h-10 px-3 font-medium">Aba</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Pendentes</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Com alerta</th>
                  <th scope="col" className="h-10 px-3 font-medium">Revisão</th>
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
                    <td className="px-3 py-1.5">
                      <ProgressoDaAba revisadas={a.aprovados + a.corrigidos + a.rejeitados} total={a.total} />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Link href={enderecoDaAba(a.documento_id, a.aba)} scroll={false} aria-label={`Revisar a aba ${a.aba} de ${a.nome_arquivo}`} className={botao.pequeno}>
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

function ProgressoDaAba({ revisadas, total }: { revisadas: number; total: number }) {
  const percentual = total > 0 ? Math.round((revisadas / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
        <div className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out" style={{ width: `${percentual}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted">
        {revisadas} de {total}
      </span>
    </div>
  );
}
