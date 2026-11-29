"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Alerta, AvisoHistorico, botao, campo, card, NaoIdentificado, Valor } from "@/components/ui";
import { useConsultaAcervo, type ObraDoAcervo } from "@/lib/acervo";
import { buscarItens, criarEmpresa, type ResultadoDaBusca } from "@/lib/api";
import { empresaAtiva, entrar, useSessao } from "@/lib/armazenamento";

type Filtros = { empresa: string; termo: string; obra: string };
type BuscaConcluida = { filtros: Filtros; resultado: ResultadoDaBusca };

// Sugestões de termos para quem ainda não sabe por onde começar.
const SUGESTOES = ["Concreto", "Aço CA-50", "Telha", "Estaca", "Cimento", "Locação"];

function escaparRegex(texto: string) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Destaca no texto as palavras buscadas (melhor esforço: a busca tolera erros de digitação). */
function Destacar({ texto, termo }: { texto: string; termo: string }) {
  const palavras = termo.split(/\s+/).filter((palavra) => palavra.length >= 2);
  if (!palavras.length) return <>{texto}</>;
  const partes = texto.split(new RegExp(`(${palavras.map(escaparRegex).join("|")})`, "gi"));
  return (
    <>
      {partes.map((parte, indice) =>
        indice % 2 === 1 ? (
          <mark key={indice} className="rounded-sm bg-primary-soft px-0.5 text-foreground">{parte}</mark>
        ) : (
          parte
        ),
      )}
    </>
  );
}

function Esqueleto() {
  return (
    <div role="status" aria-live="polite" className={`${card} divide-y divide-border`}>
      <span className="sr-only">Buscando no acervo…</span>
      {Array.from({ length: 5 }, (_, indice) => (
        <div key={indice} aria-hidden="true" className="flex items-center gap-4 px-3 py-3">
          <div className="h-4 flex-1 animate-pulse rounded bg-surface-muted" />
          <div className="hidden h-4 w-40 animate-pulse rounded bg-surface-muted sm:block" />
          <div className="h-4 w-24 animate-pulse rounded bg-surface-muted" />
        </div>
      ))}
    </div>
  );
}

export default function Projetar() {
  const sessao = useSessao();
  const empresa = empresaAtiva(sessao)?.id;
  const consultaObras = useConsultaAcervo<ObraDoAcervo[]>(empresa, "/obras");
  const [nomeEmpresa, setNomeEmpresa] = useState("");
  const [termo, setTermo] = useState("");
  const [obra, setObra] = useState("");
  const [busca, setBusca] = useState<BuscaConcluida | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  if (!sessao) return null;

  const obras = consultaObras && "dados" in consultaObras ? consultaObras.dados : null;
  const obraFiltrada = busca ? obras?.find((item) => String(item.id) === busca.filtros.obra) : undefined;

  async function consultar(filtros: Filtros, offset = 0) {
    setErro("");
    setCarregando(true);
    if (offset === 0) setBusca(null);
    try {
      const resultado = await buscarItens(filtros.empresa, filtros.termo, filtros.obra, offset);
      setBusca((anterior) => ({
        filtros,
        resultado: {
          ...resultado,
          itens: offset > 0 && anterior ? [...anterior.resultado.itens, ...resultado.itens] : resultado.itens,
        },
      }));
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível buscar os materiais.");
    } finally {
      setCarregando(false);
    }
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (empresa && termo.trim() && !carregando) {
      void consultar({ empresa, termo: termo.trim(), obra });
    }
  }

  function buscarSugestao(sugestao: string) {
    setTermo(sugestao);
    if (empresa && !carregando) void consultar({ empresa, termo: sugestao, obra });
  }

  function limpar() {
    setTermo("");
    setObra("");
    setBusca(null);
    setErro("");
  }

  async function cadastrarEmpresa(evento: FormEvent) {
    evento.preventDefault();
    if (carregando || !sessao) return;
    setErro("");
    setCarregando(true);
    try {
      const novaEmpresa = await criarEmpresa(nomeEmpresa.trim());
      entrar({ ...sessao, empresaId: novaEmpresa.id, empresas: [novaEmpresa] });
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível criar a empresa.");
    } finally {
      setCarregando(false);
    }
  }

  const itens = busca?.resultado.itens ?? [];

  return (
    <>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Planejar orçamento</h1>
        <p className="mt-1 max-w-prose text-muted">
          Consulte materiais e serviços de planilhas revisadas pelo nome, descrição ou código do insumo.
          Cada resultado mostra a obra, o arquivo e a linha de origem.
        </p>
      </div>

      {erro ? <Alerta tom="danger" titulo="Operação não concluída">{erro}</Alerta> : null}

      {!empresa ? (
        <form onSubmit={cadastrarEmpresa} className={`${card} flex max-w-2xl flex-col items-start gap-3 p-4`}>
          <div>
            <h2 className="text-base font-semibold">Crie sua empresa para começar</h2>
            <p className="text-xs text-muted">O acervo de obras e orçamentos fica separado por empresa.</p>
          </div>
          <label htmlFor="nome-empresa" className="font-medium">Nome da empresa</label>
          <input id="nome-empresa" required minLength={2} maxLength={200} className={`${campo} h-10 w-full`}
            value={nomeEmpresa} onChange={(evento) => setNomeEmpresa(evento.target.value)} />
          <button type="submit" className={botao.primario} disabled={carregando}>
            {carregando ? "Criando…" : "Criar empresa"}
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <form onSubmit={enviar} className={`${card} grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_14rem] lg:grid-cols-[minmax(0,1fr)_16rem_auto_auto] lg:items-end`}>
            <div className="flex flex-col gap-1">
              <label htmlFor="termo-busca" className="font-medium">Material, serviço ou código</label>
              <input id="termo-busca" required maxLength={200} placeholder="Ex.: concreto ou CA-50"
                autoComplete="off" className={`${campo} h-10`} value={termo}
                onChange={(evento) => setTermo(evento.target.value)} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="obra-busca" className="font-medium">
                {obras ? "Obra" : "ID da obra"} <span className="font-normal text-muted">(opcional)</span>
              </label>
              {obras ? (
                <select id="obra-busca" className={`${campo} h-10`} value={obra}
                  onChange={(evento) => setObra(evento.target.value)}>
                  <option value="">Todas as obras</option>
                  {obras.map((item) => (
                    <option key={item.id} value={item.id}>{item.nome}</option>
                  ))}
                </select>
              ) : (
                <input id="obra-busca" type="number" min={1} max={2147483647} className={`${campo} h-10`}
                  value={obra} onChange={(evento) => setObra(evento.target.value)} />
              )}
            </div>
            <button type="submit" className={botao.primario} disabled={carregando || !termo.trim()}>
              {carregando ? "Buscando…" : "Buscar no acervo"}
            </button>
            <button type="button" className={botao.secundario} onClick={limpar}
              disabled={carregando || (!termo && !obra && !busca && !erro)}>
              Limpar
            </button>
          </form>

          {!busca && !carregando ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted">Experimente:</span>
              {SUGESTOES.map((sugestao) => (
                <button key={sugestao} type="button" onClick={() => buscarSugestao(sugestao)}
                  className="inline-flex h-8 items-center rounded-full bg-surface-muted px-3 hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  {sugestao}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {carregando && !busca ? <Esqueleto /> : null}

      {busca ? (
        <section aria-labelledby="resultados-busca" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="resultados-busca" className="text-xl font-semibold">
              Resultados para “{busca.filtros.termo}”
            </h2>
            <p aria-live="polite" className="text-xs text-muted">
              {itens.length
                ? `${itens.length} ${itens.length === 1 ? "item carregado" : "itens carregados"}${busca.resultado.proximo_offset !== null ? ", há mais resultados" : ""}`
                : "Nenhum item"}
              {busca.filtros.obra ? (
                <span className="ml-2 rounded-full bg-surface-muted px-2 py-0.5 text-foreground">
                  Obra: {obraFiltrada?.nome ?? `#${busca.filtros.obra}`}
                </span>
              ) : null}
            </p>
          </div>

          {itens.length ? (
            <>
              <AvisoHistorico />
              <div className={`${card} overflow-x-auto`}>
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">Item da planilha</th>
                      <th scope="col" className="px-3 py-2 font-medium">Insumo do catálogo</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Quantidade</th>
                      <th scope="col" className="px-3 py-2 font-medium">Origem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itens.map((item) => (
                      <tr key={item.id} className="border-t border-border align-top hover:bg-surface-muted">
                        <td className="px-3 py-2">
                          <Destacar texto={item.descricao} termo={busca.filtros.termo} />
                        </td>
                        <td className="px-3 py-2">
                          {item.insumo_nome ? <Destacar texto={item.insumo_nome} termo={busca.filtros.termo} /> : <NaoIdentificado />}
                          {item.insumo_codigo ? <span className="block font-mono text-xs text-muted">{item.insumo_codigo}</span> : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {item.quantidade === null ? <NaoIdentificado /> : (
                            <>
                              <Valor valor={Number(item.quantidade)} unidade={item.unidade ?? ""} casas={4} />
                              {item.unidade === null ? <span className="block text-xs text-muted">Unidade não identificada</span> : null}
                            </>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <Link href={`/obras/${item.obra_id}`} className="block font-medium text-primary hover:underline">
                            {item.obra_nome} (#{item.obra_id})
                          </Link>
                          <span className="block font-mono text-xs">{item.nome_arquivo}{item.revisao ? ` · rev. ${item.revisao}` : ""}</span>
                          <span className="block text-xs text-muted">aba {item.aba} · linha {item.linha}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className={`${card} flex max-w-2xl flex-col gap-2 p-4`}>
              <p className="font-semibold">Nenhum material encontrado para “{busca.filtros.termo}”.</p>
              <ul className="list-disc pl-5 text-muted">
                <li>Tente outro termo, só parte do nome ou o código do insumo.</li>
                {busca.filtros.obra ? <li>Remova o filtro de obra para buscar em todo o acervo.</li> : null}
                <li>A busca mostra só itens de planilhas já revisados (aprovados ou corrigidos).</li>
              </ul>
            </div>
          )}

          {carregando ? <Esqueleto /> : null}
          {busca.resultado.proximo_offset !== null ? (
            <button type="button" className={`${botao.secundario} self-start`} disabled={carregando}
              onClick={() => void consultar(busca.filtros, busca.resultado.proximo_offset ?? 0)}>
              {carregando ? "Carregando…" : "Carregar mais"}
            </button>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
