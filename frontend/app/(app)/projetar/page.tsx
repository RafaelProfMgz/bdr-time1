"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { DialogObra } from "@/components/DialogObra";
import { MontadorOrcamento } from "@/components/MontadorOrcamento";
import { QuadroMateriais } from "@/components/QuadroMateriais";
import {
  Alerta,
  AvisoHistorico,
  botao,
  campo,
  card,
  NaoIdentificado,
  Similaridade,
  Texto,
  Valor,
} from "@/components/ui";
import { useSessao } from "@/lib/armazenamento";
import { ROTULOS, UNIDADES } from "@/lib/extracao";
import { formatarNumero, formatarPct } from "@/lib/formato";
import { agregarMateriais } from "@/lib/materiais";
import {
  ErroPedido,
  FORMATOS_ACEITOS,
  lerArquivoDoPedido,
  planejar,
  salvarOrcamento,
} from "@/lib/servico";
import type { ChavesPedido, ItemOrcamento, ObraSemelhante, ResultadoPlanejamento } from "@/lib/tipos";

const EXEMPLOS = [
  "Armazém graneleiro de 4.900 m², 122 x 40 x 14 m, capacidade de 61 mil toneladas, em Lucas do Rio Verde/MT, fundação em estaca hélice contínua.",
  "Novo armazém em Goiás com 3.500 m2 e 42.000 t, fundação por estaca hélice.",
  "Armazém graneleiro pequeno, 1.600 m², estaca pré-moldada, no Rio Grande do Sul.",
];

/** Diferença acima deste limite pede validação da engenharia (provisório, pendência 4 do plano). */
const LIMITE_VALIDACAO_PCT = 30;
const REFERENCIAS_PADRAO = 5;

type Estado =
  | { tipo: "vazio" }
  | { tipo: "processando"; pedido: string }
  | { tipo: "erro"; pedido: string; mensagem: string; lacunas: string[] }
  | { tipo: "pronto"; resultado: ResultadoPlanejamento };

function valorChave(chaves: ChavesPedido, k: keyof ChavesPedido) {
  const v = chaves[k];
  if (v === null) return <NaoIdentificado />;
  if (typeof v === "number") return <Valor valor={v} unidade={UNIDADES[k]} casas={k === "capacidade" ? 0 : 2} />;
  return <>{v}</>;
}

export default function Projetar() {
  const router = useRouter();
  const sessao = useSessao();
  const [texto, setTexto] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [estado, setEstado] = useState<Estado>({ tipo: "vazio" });
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [aberta, setAberta] = useState<ObraSemelhante | null>(null);
  const [salvando, setSalvando] = useState(false);
  const inputArquivo = useRef<HTMLInputElement>(null);

  const resultado = estado.tipo === "pronto" ? estado.resultado : null;

  const referencias = useMemo(
    () => (resultado ? resultado.semelhantes.filter((s) => selecionadas.has(s.obra.id)) : []),
    [resultado, selecionadas],
  );
  const materiais = useMemo(() => agregarMateriais(referencias.map((r) => r.obra)), [referencias]);

  async function enviar(e?: FormEvent) {
    e?.preventDefault();
    if (estado.tipo === "processando") return;
    let pedido = texto.trim();
    if (arquivo) {
      try {
        const conteudo = await lerArquivoDoPedido(arquivo);
        pedido = pedido ? `${pedido}\n\n${conteudo}` : conteudo;
      } catch (err) {
        setErroArquivo(err instanceof Error ? err.message : "Não foi possível ler o arquivo.");
        return;
      }
    }
    setErroArquivo(null);
    setEstado({ tipo: "processando", pedido });
    try {
      const r = await planejar(pedido);
      setSelecionadas(new Set(r.semelhantes.slice(0, REFERENCIAS_PADRAO).map((s) => s.obra.id)));
      setEstado({ tipo: "pronto", resultado: r });
    } catch (err) {
      setEstado({
        tipo: "erro",
        pedido,
        mensagem: err instanceof Error ? err.message : "Erro inesperado ao processar o pedido.",
        lacunas: err instanceof ErroPedido ? err.lacunas : [],
      });
    }
  }

  function aoTeclar(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void enviar();
    }
  }

  function escolherArquivo(f: File | null) {
    setArquivo(f);
    setErroArquivo(null);
    if (!f) return;
    const ext = f.name.slice(f.name.lastIndexOf(".")).toLowerCase();
    if (!FORMATOS_ACEITOS.includes(ext)) {
      setErroArquivo(`Formato ${ext} não aceito. Envie PDF com texto selecionável, MD ou TXT.`);
      setArquivo(null);
      if (inputArquivo.current) inputArquivo.current.value = "";
    }
  }

  function alternar(id: string) {
    setSelecionadas((s) => {
      const nova = new Set(s);
      if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });
  }

  async function salvar(nome: string, itens: ItemOrcamento[]) {
    if (!resultado || !sessao) return;
    setSalvando(true);
    const salvo = await salvarOrcamento({
      id: crypto.randomUUID(),
      nome,
      pedido: resultado.pedido,
      chaves: resultado.chaves,
      itens,
      obrasReferencia: referencias.map((r) => ({
        id: r.obra.id,
        nome: r.obra.nome,
        similaridade: r.similaridade,
      })),
      autor: sessao.nome,
      criadoEm: new Date().toISOString(),
    });
    router.push(`/orcamentos/${salvo.id}`);
  }

  const pedidoAtual =
    estado.tipo === "pronto" ? estado.resultado.pedido : estado.tipo === "vazio" ? null : estado.pedido;

  const nomeSugerido = resultado
    ? `${resultado.chaves.tipologia ?? "Obra"}${resultado.chaves.cidade ? ` ${resultado.chaves.cidade}` : ""}${resultado.chaves.uf ? `/${resultado.chaves.uf}` : ""}${resultado.chaves.area ? ` ${formatarNumero(resultado.chaves.area, 0)} m²` : ""}`
    : "";

  return (
    <>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Planejar orçamento</h1>
        <p className="mt-1 max-w-prose text-muted">
          Descreva o pedido do cliente ou anexe o arquivo. O Traço procura obras parecidas no acervo e
          mostra quanto de cada material foi usado nelas.
        </p>
      </div>

      {/* Conversa: pedido do usuário e resposta do sistema */}
      {pedidoAtual ? (
        <section aria-label="Conversa" className="flex flex-col gap-3">
          <div className="ml-auto max-w-2xl rounded-lg bg-primary px-4 py-3 whitespace-pre-wrap text-primary-foreground">
            {pedidoAtual}
          </div>
          <div className={`${card} mr-auto w-full max-w-3xl p-4`}>
            {estado.tipo === "processando" ? (
              <p role="status" className="text-muted">
                Lendo o pedido, buscando no acervo e comparando obras…
              </p>
            ) : estado.tipo === "erro" ? (
              <div className="flex flex-col gap-2">
                <Alerta tom="danger" titulo="Não consegui buscar com este pedido">
                  {estado.mensagem}
                </Alerta>
                {estado.lacunas.length ? (
                  <p className="text-xs text-muted">Faltam no pedido: {estado.lacunas.join(", ")}.</p>
                ) : null}
              </div>
            ) : resultado ? (
              <div className="flex flex-col gap-3">
                <p>
                  Encontrei <strong>{resultado.semelhantes.length}</strong> obras semelhantes em{" "}
                  <span className="font-mono tabular-nums">{resultado.tempoMs} ms</span>. Usei as{" "}
                  {Math.min(REFERENCIAS_PADRAO, resultado.semelhantes.length)} mais parecidas como referência
                  para os materiais; você pode mudar a seleção.
                </p>
                <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-3">
                  {(Object.keys(ROTULOS) as (keyof ChavesPedido)[]).map((k) => (
                    <div key={k} className="flex justify-between gap-2 border-b border-border py-1">
                      <dt className="text-muted">{ROTULOS[k]}</dt>
                      <dd className="text-right">{valorChave(resultado.chaves, k)}</dd>
                    </div>
                  ))}
                </dl>
                {resultado.lacunas.length ? (
                  <p className="text-xs text-muted">
                    Para refinar a busca, complete no pedido: {resultado.lacunas.join(", ")}.
                  </p>
                ) : null}
                <details>
                  <summary className="cursor-pointer text-xs font-medium text-primary">
                    Ver pedido convertido em MD
                  </summary>
                  <pre className="mt-2 overflow-x-auto rounded-md bg-surface-muted p-3 font-mono text-xs">
                    {resultado.markdown}
                  </pre>
                </details>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Entrada estilo chat (M6) */}
      <form onSubmit={enviar} className={`${card} no-print flex flex-col gap-3 p-4`}>
        <label htmlFor="pedido" className="font-medium">
          {pedidoAtual ? "Novo pedido ou pedido refinado" : "Pedido do cliente"}
        </label>
        <textarea
          id="pedido"
          rows={3}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={aoTeclar}
          placeholder="Ex.: armazém graneleiro de 4.800 m², 60 mil t, Sorriso/MT, estaca hélice contínua"
          className={`${campo} resize-y py-2`}
          aria-describedby="dica-pedido"
        />
        <p id="dica-pedido" className="text-xs text-muted">
          Enter envia, Shift + Enter quebra a linha. Arquivos aceitos: PDF com texto selecionável, MD ou TXT
          (até 5 MB).
        </p>
        {!pedidoAtual ? (
          <div className="flex flex-wrap gap-2">
            {EXEMPLOS.map((ex, i) => (
              <button
                key={ex}
                type="button"
                onClick={() => setTexto(ex)}
                className="rounded-full bg-surface-muted px-3 py-1 text-left text-xs hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Exemplo {i + 1}: {ex.slice(0, 48)}…
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <input
              ref={inputArquivo}
              id="arquivo"
              type="file"
              accept={FORMATOS_ACEITOS.join(",")}
              className="sr-only"
              onChange={(e) => escolherArquivo(e.target.files?.[0] ?? null)}
            />
            <label htmlFor="arquivo" className={`${botao.pequeno} cursor-pointer`}>
              Anexar arquivo
            </label>
            {arquivo ? (
              <span className="flex items-center gap-1 text-xs">
                <span className="font-mono">{arquivo.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setArquivo(null);
                    if (inputArquivo.current) inputArquivo.current.value = "";
                  }}
                  className={botao.fantasma}
                  aria-label={`Remover ${arquivo.name}`}
                >
                  Remover
                </button>
              </span>
            ) : null}
          </div>
          <button
            type="submit"
            disabled={estado.tipo === "processando" || (!texto.trim() && !arquivo)}
            className={botao.primario}
          >
            {estado.tipo === "processando" ? "Buscando…" : "Buscar obras semelhantes"}
          </button>
        </div>
        {erroArquivo ? (
          <p role="alert" className="text-xs text-danger">
            {erroArquivo}
          </p>
        ) : null}
      </form>

      {resultado ? (
        <>
          {/* Lista de resultados (M10) */}
          <section aria-labelledby="titulo-semelhantes" className="flex flex-col gap-3">
            <h2 id="titulo-semelhantes" className="text-xl font-semibold">
              Obras semelhantes
            </h2>
            <AvisoHistorico />
            {resultado.semelhantes.length === 0 ? (
              <div className={`${card} p-4`}>
                <p className="font-semibold">Nenhuma obra encontrada</p>
                <p className="mt-1 text-muted">
                  Não há obras de {resultado.chaves.tipologia} com dados comparáveis. Inclua área, capacidade ou
                  dimensões no pedido.
                </p>
              </div>
            ) : (
              <div className={`${card} overflow-x-auto`}>
                <table className="w-full min-w-[52rem] text-left">
                  <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                    <tr>
                      <th className="h-10 px-3 font-medium">Referência</th>
                      <th className="h-10 px-3 font-medium">Obra</th>
                      <th className="h-10 px-3 text-right font-medium">Área</th>
                      <th className="h-10 px-3 text-right font-medium">Capacidade</th>
                      <th className="h-10 px-3 font-medium">Fundação</th>
                      <th className="h-10 px-3 font-medium">Similaridade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.semelhantes.map((s) => {
                      const grandes = s.comparados.filter((c) => Math.abs(c.diferencaPct) > LIMITE_VALIDACAO_PCT);
                      const marcada = selecionadas.has(s.obra.id);
                      return (
                        <tr
                          key={s.obra.id}
                          className={`border-t border-border hover:bg-surface-muted ${marcada ? "bg-primary-soft" : ""}`}
                        >
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={marcada}
                              onChange={() => alternar(s.obra.id)}
                              aria-label={`Usar ${s.obra.nome} como referência`}
                              className="size-4 accent-[var(--primary)]"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => setAberta(s)}
                              className="text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            >
                              {s.obra.nome}
                            </button>
                            <p className="text-xs text-muted">
                              {s.obra.tipologia} · {s.obra.ano} ·{" "}
                              <span className="font-mono">{s.obra.arquivo}</span>
                            </p>
                            {grandes.length ? (
                              <p className="mt-1 text-xs font-medium text-warning">
                                Requer validação da engenharia:{" "}
                                {grandes
                                  .map((g) => `${g.campo} ${g.diferencaPct > 0 ? "+" : ""}${formatarPct(g.diferencaPct)}`)
                                  .join(", ")}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <Valor valor={s.obra.area} unidade="m²" />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <Valor valor={s.obra.capacidade} unidade="t" casas={0} />
                          </td>
                          <td className="px-3 py-2">
                            <Texto valor={s.obra.fundacao} />
                          </td>
                          <td className="px-3 py-2">
                            <Similaridade valor={s.similaridade} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Histórico de materiais e estatísticas (M11, M12) */}
          <section aria-labelledby="titulo-materiais" className="flex flex-col gap-3">
            <div>
              <h2 id="titulo-materiais" className="text-xl font-semibold">
                Materiais usados nas obras de referência
              </h2>
              <p className="text-muted">
                {referencias.length} obras marcadas. Clique no material para ver o valor de cada obra e a origem.
              </p>
            </div>
            <QuadroMateriais materiais={materiais} />
          </section>

          {/* Sugestão de orçamento (M13) e salvar (M14) */}
          {materiais.length ? (
            <section aria-labelledby="titulo-sugestao" className="flex flex-col gap-3">
              <div>
                <h2 id="titulo-sugestao" className="text-xl font-semibold">
                  Sugestão de orçamento
                </h2>
                <p className="max-w-prose text-muted">
                  Preenchida com a mediana das obras de referência. Troque para média ou moda, ajuste valores e
                  desmarque o que não se aplica antes de salvar.
                </p>
              </div>
              <MontadorOrcamento
                key={[...selecionadas].sort().join(",")}
                materiais={materiais}
                nomeSugerido={nomeSugerido}
                salvando={salvando}
                aoSalvar={(n, i) => void salvar(n, i)}
              />
            </section>
          ) : null}
        </>
      ) : null}

      <DialogObra item={aberta} aoFechar={() => setAberta(null)} />
    </>
  );
}
