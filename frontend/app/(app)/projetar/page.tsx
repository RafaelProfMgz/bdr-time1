"use client";

import { TextoDaIa } from "@/components/TextoDaIa";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CampoPedido } from "@/components/CampoPedido";
import { DialogObra } from "@/components/DialogObra";
import { MontadorOrcamento } from "@/components/MontadorOrcamento";
import { QuadroMateriais } from "@/components/QuadroMateriais";
import {
  Alerta,
  AvisoHistorico,
  card,
  NaoIdentificado,
  Similaridade,
  Texto,
  Valor,
} from "@/components/ui";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { ROTULOS, UNIDADES } from "@/lib/extracao";
import { formatarNumero, formatarPct } from "@/lib/formato";
import { agregarMateriais } from "@/lib/materiais";
import {
  ErroPedido,
  FORMATOS_ACEITOS,
  lerArquivoDoPedido,
  planejar,
  salvarOrcamento,
  TAMANHO_MAXIMO,
} from "@/lib/servico";
import type { ChavesPedido, ItemOrcamento, ObraSemelhante, ResultadoPlanejamento } from "@/lib/tipos";

// Exemplos com tipologias que existem no acervo hoje (o ranking só compara a mesma tipologia).
const EXEMPLOS = [
  "Unidade de beneficiamento de grãos em Lucas do Rio Verde/MT, com 5.000 m² e capacidade de 60 mil toneladas.",
  "Barracão industrial de 2.200 m² no Mato Grosso do Sul.",
  "Galpão de classificação com 4.000 m² no Paraná, fundação em sapata isolada.",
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
  const empresa = empresaAtiva(useSessao());
  const [texto, setTexto] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [estado, setEstado] = useState<Estado>({ tipo: "vazio" });
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [aberta, setAberta] = useState<ObraSemelhante | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState<string | null>(null);

  const resultado = estado.tipo === "pronto" ? estado.resultado : null;

  const referencias = useMemo(
    () => (resultado ? resultado.semelhantes.filter((s) => selecionadas.has(s.obra.id)) : []),
    [resultado, selecionadas],
  );
  const materiais = useMemo(() => agregarMateriais(referencias.map((r) => r.obra)), [referencias]);

  async function enviar() {
    if (estado.tipo === "processando" || !empresa) return;
    let pedido = texto.trim();
    if (arquivo) {
      try {
        const conteudo = await lerArquivoDoPedido(empresa.id, arquivo);
        pedido = pedido ? `${pedido}\n\n${conteudo}` : conteudo;
      } catch (err) {
        setErroArquivo(err instanceof Error ? err.message : "Não foi possível ler o arquivo.");
        return;
      }
    }
    setErroArquivo(null);
    setEstado({ tipo: "processando", pedido });
    try {
      const r = await planejar(empresa.id, pedido);
      setSelecionadas(new Set(r.semelhantes.slice(0, REFERENCIAS_PADRAO).map((s) => s.obra.id)));
      setEstado({ tipo: "pronto", resultado: r });
      setTexto("");
      setArquivo(null);
    } catch (err) {
      setEstado({
        tipo: "erro",
        pedido,
        mensagem: err instanceof Error ? err.message : "Erro inesperado ao processar o pedido.",
        lacunas: err instanceof ErroPedido ? err.lacunas : [],
      });
    }
  }

  function escolherArquivo(f: File | null) {
    setArquivo(f);
    setErroArquivo(null);
    if (!f) return;
    const ext = f.name.slice(f.name.lastIndexOf(".")).toLowerCase();
    if (!FORMATOS_ACEITOS.includes(ext)) {
      setErroArquivo(`Formato ${ext} não aceito. Envie PDF com texto selecionável, XLSX, CSV, TXT ou MD.`);
      setArquivo(null);
    } else if (f.size > TAMANHO_MAXIMO) {
      setErroArquivo("Arquivo maior que 10 MB. Envie um arquivo menor ou cole o texto.");
      setArquivo(null);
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
    if (!resultado || !empresa) return;
    setSalvando(true);
    setErroSalvar(null);
    try {
      const id = await salvarOrcamento(empresa.id, {
        nome,
        pedido: resultado.pedido,
        markdown: resultado.markdown,
        itens,
        obrasReferencia: referencias.map((r) => ({ id: r.obra.id, similaridade: r.similaridade })),
      });
      router.push(`/orcamentos/${id}`);
    } catch (e) {
      setErroSalvar(e instanceof Error ? e.message : "Não foi possível salvar o orçamento.");
      setSalvando(false);
    }
  }

  const pedidoAtual =
    estado.tipo === "pronto" ? estado.resultado.pedido : estado.tipo === "vazio" ? null : estado.pedido;

  const nomeSugerido = resultado
    ? `${resultado.chaves.tipologia ?? "Obra"}${resultado.chaves.cidade ? ` ${resultado.chaves.cidade}` : ""}${resultado.chaves.uf ? `/${resultado.chaves.uf}` : ""}${resultado.chaves.area ? ` ${formatarNumero(resultado.chaves.area, 0)} m²` : ""}`
    : "";

  return (
    <>
      <title>Planejar orçamento | Traço</title>
      {/* Sem conversa: título e caixa de pedido na mesma coluna, centralizados na tela */}
      <div className={pedidoAtual ? "" : "mx-auto flex w-full max-w-3xl flex-col pt-2 sm:items-center sm:pt-[8vh] sm:text-center"}>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Planejar orçamento</h1>
        <p className={`mt-1 max-w-prose text-muted ${pedidoAtual ? "" : "mx-auto"}`}>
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
                {resultado.entendimento ? <p className="font-medium">{resultado.entendimento}</p> : null}
                <p>
                  Encontrei <strong>{resultado.semelhantes.length}</strong> obras semelhantes em{" "}
                  <span className="tabular-nums">{resultado.tempoMs} ms</span>. Usei as{" "}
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
                {resultado.respostaIa ? (
                  <section aria-label="Análise do assistente" className="rounded-md bg-surface-muted p-3">
                    <TextoDaIa texto={resultado.respostaIa} />
                    <p className="mt-3 text-xs text-muted">
                      Resumo das referências históricas encontradas. Confira os dados e suas origens
                      antes de usar no orçamento.
                    </p>
                  </section>
                ) : resultado.entendimento === null ? (
                  <p className="text-xs text-muted">Assistente indisponível: busca feita pela leitura automática do pedido.</p>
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

      {/* Entrada estilo chat (M6): caixa grande no centro até o primeiro pedido */}
      <div className={pedidoAtual ? "" : "mx-auto -mt-2 w-full max-w-3xl"}>
      <CampoPedido
        empresaId={empresa?.id}
        texto={texto}
        aoMudarTexto={setTexto}
        arquivo={arquivo}
        aoEscolherArquivo={escolherArquivo}
        erro={erroArquivo}
        ocupado={estado.tipo === "processando"}
        centralizado={!pedidoAtual}
        exemplos={EXEMPLOS}
        aoEnviar={() => void enviar()}
      />
      </div>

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
                  A base desta empresa ainda não tem obras para comparar com este pedido.
                </p>
              </div>
            ) : (
              <>
              {/* Celular: cartões. Tocar no cartão marca a obra; o nome abre a ficha. */}
              <ul className="flex flex-col gap-3 md:hidden">
                {resultado.semelhantes.map((s) => {
                  const grandes = s.comparados.filter((c) => Math.abs(c.diferencaPct) > LIMITE_VALIDACAO_PCT);
                  const marcada = selecionadas.has(s.obra.id);
                  return (
                    <li key={s.obra.id} className={`${card} p-4 ${marcada ? "border-primary bg-primary-soft" : ""}`}>
                      <button
                        type="button"
                        onClick={() => setAberta(s)}
                        className="min-h-11 text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {s.obra.nome}
                      </button>
                      <div className="mb-2"><Similaridade valor={s.similaridade} /></div>
                      <p className="text-xs text-muted">
                        {s.obra.tipologia} · {s.obra.ano ?? "ano não identificado"}
                        {s.obra.arquivo ? <> · <span className="font-mono">{s.obra.arquivo}</span></> : null}
                      </p>
                      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1">
                        <dt className="text-muted">Área</dt>
                        <dd className="text-right"><Valor valor={s.obra.area} unidade="m²" /></dd>
                        <dt className="text-muted">Capacidade</dt>
                        <dd className="text-right"><Valor valor={s.obra.capacidade} unidade="t" casas={0} /></dd>
                        <dt className="text-muted">Fundação</dt>
                        <dd className="text-right"><Texto valor={s.obra.fundacao} /></dd>
                      </dl>
                      {grandes.length ? (
                        <p className="mt-2 text-xs font-medium text-warning">
                          Requer validação da engenharia:{" "}
                          {grandes.map((g) => `${g.campo} ${g.diferencaPct > 0 ? "+" : ""}${formatarPct(g.diferencaPct)}`).join(", ")}
                        </p>
                      ) : null}
                      <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border-input bg-surface px-3 font-medium">
                        <input
                          type="checkbox"
                          checked={marcada}
                          onChange={() => alternar(s.obra.id)}
                          className="size-5 accent-[var(--primary)]"
                        />
                        Usar como referência
                      </label>
                    </li>
                  );
                })}
              </ul>
              <div className={`${card} hidden overflow-x-auto md:block`}>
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
              </>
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
            <QuadroMateriais materiais={materiais} referenciasSelecionadas={referencias.length} comAviso={false} />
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
              {erroSalvar ? (
                <Alerta tom="danger" titulo="Orçamento não salvo">
                  {erroSalvar}
                </Alerta>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}

      <DialogObra item={aberta} aoFechar={() => setAberta(null)} />
    </>
  );
}
