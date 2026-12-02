"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Carregando } from "@/components/historico/comum";
import { FraseGuia } from "@/components/guia/FraseGuia";
import { ProgressoDaAba } from "@/components/revisao/comum";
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
      <FraseGuia
        titulo={
          dados && dados.total > 0 && !termo
            ? `${dados.total} ${dados.total === 1 ? "aba espera" : "abas esperam"} sua conferência.`
            : "Revisão em lote"
        }
        texto="Abas de planilhas com linhas pendentes. Confira as linhas com alerta e uma amostra das demais e aprove a aba inteira: só então os valores entram no Planejar."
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
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do arquivo ou da aba" className={`${campo} h-10 w-full pl-9 font-normal`} />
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
          <dl className="quadriculado grid grid-cols-3 overflow-hidden rounded-xl border border-border bg-surface">
            <div className="flex min-w-0 flex-col gap-1 px-4 py-4 sm:px-6 sm:py-5">
              <dt className="order-2 text-sm text-muted">{dados.total === 1 ? "aba pendente" : "abas pendentes"}</dt>
              <dd aria-live="polite" className="numero-kpi order-1 text-[1.75rem] sm:text-[2.25rem]">{dados.total}</dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1 border-l border-border px-4 py-4 sm:px-6 sm:py-5">
              <dt className="order-2 text-sm text-muted">linhas pendentes{paginas > 1 ? " nesta página" : ""}</dt>
              <dd className="numero-kpi order-1 text-[1.75rem] sm:text-[2.25rem]">{somas.pendentes}</dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1 border-l border-border px-4 py-4 sm:px-6 sm:py-5">
              <dt className="order-2 text-sm text-muted">com alerta{paginas > 1 ? " nesta página" : ""}</dt>
              <dd className={`numero-kpi order-1 text-[1.75rem] sm:text-[2.25rem] ${somas.alertas ? "text-warning" : ""}`}>{somas.alertas}</dd>
            </div>
          </dl>
          <TabelaRolavel rotulo="Abas com linhas pendentes de revisão">
            <table className="tabela-cartoes w-full min-w-[46rem] text-left text-sm max-[759px]:min-w-0">
              <caption className="sr-only">Abas com linhas pendentes de revisão</caption>
              <thead className="bg-surface-muted text-xs text-muted">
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
                    <td data-label="Arquivo" className="px-3 py-1.5 font-mono text-xs break-all">{a.nome_arquivo}</td>
                    <td data-label="Aba" className="px-3 py-1.5 font-medium">{a.aba}</td>
                    <td data-label="Pendentes" className="px-3 py-1.5 text-right tabular-nums">{a.pendentes}</td>
                    <td data-label="Com alerta" className={`px-3 py-1.5 text-right tabular-nums ${a.com_alerta ? "font-medium text-warning" : ""}`}>{a.com_alerta}</td>
                    <td data-label="Revisão" className="px-3 py-1.5">
                      <ProgressoDaAba revisadas={a.aprovados + a.corrigidos + a.rejeitados} total={a.total} rotulo={`Linhas revisadas na aba ${a.aba}`} />
                    </td>
                    <td className="px-3 py-1.5 text-right max-[759px]:text-left">
                      <Link href={enderecoDaAba(a.documento_id, a.aba)} scroll={false} aria-label={`Revisar a aba ${a.aba} de ${a.nome_arquivo}`} className={botao.primario}>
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

