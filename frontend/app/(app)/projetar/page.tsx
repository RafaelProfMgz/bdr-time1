"use client";

import { LoaderCircle, MessageSquarePlus, PanelRightOpen, Paperclip } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Suspense, useEffect, useRef, useState, type MouseEvent } from "react";
import { CampoPedido } from "@/components/CampoPedido";
import { TextoDaIa } from "@/components/TextoDaIa";
import { Alerta, botao } from "@/components/ui";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarNumero } from "@/lib/formato";
import { CHAVE_SESSAO } from "@/lib/rascunho-planejar";
import { rotas } from "@/lib/rotas";
import { agregarMateriais } from "@/lib/materiais";
import {
  ErroPedido,
  FORMATOS_ACEITOS,
  MAXIMO_ANEXOS,
  planejar,
  salvarOrcamento,
  TAMANHO_MAXIMO,
} from "@/lib/servico";
import type { ItemOrcamento, ResultadoPlanejamento } from "@/lib/tipos";
import { PainelDoProjeto, REFERENCIAS_PADRAO, type DadosDoProjeto } from "./PainelDoProjeto";

const EXEMPLOS = [
  "Unidade de beneficiamento de grãos em Lucas do Rio Verde/MT, com 5.000 m² e capacidade de 60 mil toneladas.",
  "Barracão industrial de 2.200 m² no Mato Grosso do Sul.",
  "Galpão de classificação com 4.000 m² no Paraná, fundação em sapata isolada.",
];

type Turno = { pedido: string; anexos: string[] } & (
  | { tipo: "processando" }
  | { tipo: "erro"; mensagem: string; lacunas: string[] }
  | ({ tipo: "pronto" } & DadosDoProjeto)
);

type TurnoSalvo = Omit<Extract<Turno, { tipo: "pronto" }>, "selecionadas"> & { selecionadas: string[] };

function salvarSessao(turnos: Turno[], texto: string) {
  try {
    const util = turnos.filter((t) => t.tipo !== "processando").map((t) =>
      t.tipo === "pronto" ? { ...t, selecionadas: [...t.selecionadas] } : t,
    );
    if (!util.length && !texto) sessionStorage.removeItem(CHAVE_SESSAO);
    else sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify({ turnos: util, texto }));
  } catch {
    // Armazenamento cheio ou indisponível: a conversa só não sobrevive ao recarregar.
  }
}

function lerSessao(): { turnos: Turno[]; texto: string } | null {
  try {
    const bruto = sessionStorage.getItem(CHAVE_SESSAO);
    if (!bruto) return null;
    const dados = JSON.parse(bruto) as { turnos: (Turno | TurnoSalvo)[]; texto: string };
    const turnos = dados.turnos.map((t) =>
      t.tipo === "pronto" ? { ...t, selecionadas: new Set(t.selecionadas) } : t,
    ) as Turno[];
    return { turnos, texto: dados.texto ?? "" };
  } catch {
    return null;
  }
}

function temAjustesNaoSalvos(turnos: Turno[]) {
  return turnos.some((t) =>
    t.tipo === "pronto" &&
    (Object.keys(t.rascunho.ajustes).length > 0 || t.rascunho.nome !== rascunhoInicial(t.resultado).nome),
  );
}

function rascunhoInicial({ chaves }: ResultadoPlanejamento) {
  const nome = `${chaves.tipologia ?? "Obra"}${chaves.cidade ? ` ${chaves.cidade}` : ""}${chaves.uf ? `/${chaves.uf}` : ""}${chaves.area ? ` ${formatarNumero(chaves.area, 0)} m²` : ""}`;
  return { nome, ajustes: {} };
}

export default function Projetar() {
  const [chat, setChat] = useState(0);

  return (
    <Suspense fallback={<p role="status" className="text-muted">Carregando o Planejar…</p>}>
      <ConversaDoProjeto
        key={chat}
        focarPedido={chat > 0}
        aoCriarChat={() => setChat((atual) => atual + 1)}
      />
    </Suspense>
  );
}

function ConversaDoProjeto({ focarPedido, aoCriarChat }: {
  focarPedido: boolean;
  aoCriarChat: () => void;
}) {
  const router = useRouter();
  const empresa = empresaAtiva(useSessao());
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const { ler, escrever } = useParametrosUrl();
  const indicePainel = Number(ler("projeto"));
  const painel = ler("projeto") !== null && Number.isInteger(indicePainel) ? { indice: indicePainel, aberto: true } : null;
  const [salvando, setSalvando] = useState(false);
  const [restaurado, setRestaurado] = useState(false);
  const conversa = useRef<HTMLDivElement>(null);
  const botaoDoPainel = useRef<HTMLButtonElement>(null);

  const ultimoTurno = turnos.at(-1);
  const ocupado = ultimoTurno?.tipo === "processando";
  const ultimoProjeto = turnos.reduce(
    (ultimo, turno, indice) => turno.tipo === "pronto" ? indice : ultimo,
    -1,
  );
  const projeto = painel ? turnos[painel.indice] : null;

  useEffect(() => {
    const salva = lerSessao();
    if (salva) {
      setTurnos(salva.turnos);
      setTexto(salva.texto);
    }
    setRestaurado(true);
  }, []);

  useEffect(() => {
    if (restaurado) salvarSessao(turnos, texto);
  }, [restaurado, turnos, texto]);

  const alteracoesPendentes = temAjustesNaoSalvos(turnos);
  useEffect(() => {
    if (!alteracoesPendentes) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [alteracoesPendentes]);

  useEffect(() => {
    if (conversa.current) conversa.current.scrollTop = conversa.current.scrollHeight;
  }, [turnos.length, ultimoTurno?.tipo]);

  useEffect(() => {
    if (focarPedido) document.getElementById("pedido")?.focus();
  }, [focarPedido]);

  function atualizarTurno(indice: number, atualizar: (turno: Turno) => Turno) {
    setTurnos((atuais) => atuais.map((turno, posicao) => posicao === indice ? atualizar(turno) : turno));
  }

  async function enviar(textoDoPedido = texto) {
    const pedido = textoDoPedido.trim();
    const anexos = arquivos;
    if (ocupado || !empresa || (!pedido && !anexos.length)) return;

    const indice = turnos.length;
    const mensagem = { pedido, anexos: anexos.map((anexo) => anexo.name) };
    setTurnos((atuais) => [...atuais, { ...mensagem, tipo: "processando" }]);
    setTexto("");
    setArquivos([]);
    setErroArquivo(null);
    try {
      const resultado = await planejar(empresa.id, pedido, anexos);
      const selecionadas = new Set(resultado.semelhantes.slice(0, REFERENCIAS_PADRAO).map((s) => s.obra.id));
      atualizarTurno(indice, () => ({
        ...mensagem,
        tipo: "pronto",
        resultado,
        selecionadas,
        rascunho: rascunhoInicial(resultado),
        erroSalvar: null,
      }));
      escrever({ projeto: String(indice) }, { modo: "push" });
    } catch (err) {
      atualizarTurno(indice, () => ({
        ...mensagem,
        tipo: "erro",
        mensagem: err instanceof Error ? err.message : "Erro inesperado ao processar o pedido.",
        lacunas: err instanceof ErroPedido ? err.lacunas : [],
      }));
      setTexto((atual) => atual || textoDoPedido);
      setArquivos((atual) => (atual.length ? atual : anexos));
    }
  }

  function escolherArquivos(escolhidos: File[]) {
    setErroArquivo(null);
    const aceitos: File[] = [];
    for (const f of escolhidos) {
      const ext = f.name.slice(f.name.lastIndexOf(".")).toLowerCase();
      if (!FORMATOS_ACEITOS.includes(ext)) {
        setErroArquivo(`Formato ${ext} não aceito. Envie PDF com texto selecionável, XLSX, XLS, XLSB, CSV, TXT ou MD.`);
      } else if (f.size > TAMANHO_MAXIMO) {
        setErroArquivo(`${f.name} tem mais de 10 MB. Envie um arquivo menor ou cole o texto.`);
      } else if (aceitos.length >= MAXIMO_ANEXOS) {
        setErroArquivo(`Envie no máximo ${MAXIMO_ANEXOS} arquivos.`);
      } else aceitos.push(f);
    }
    setArquivos(aceitos);
  }

  function abrirPainel(e: MouseEvent<HTMLButtonElement>, indice: number) {
    botaoDoPainel.current = e.currentTarget;
    escrever({ projeto: String(indice) }, { modo: "push" });
  }

  function atualizarProjeto(indice: number, atualizar: (dados: DadosDoProjeto) => DadosDoProjeto) {
    atualizarTurno(indice, (turno) => turno.tipo === "pronto" ? { ...turno, ...atualizar(turno) } : turno);
  }

  function alternarReferencia(indice: number, id: string) {
    atualizarProjeto(indice, (dados) => {
      const selecionadas = new Set(dados.selecionadas);
      if (selecionadas.has(id)) selecionadas.delete(id);
      else selecionadas.add(id);
      const chavesAtuais = new Set(
        agregarMateriais(dados.resultado.semelhantes.filter((s) => selecionadas.has(s.obra.id)).map((s) => s.obra)).map((m) => m.chave),
      );
      const ajustes = Object.fromEntries(Object.entries(dados.rascunho.ajustes).filter(([chave]) => chavesAtuais.has(chave)));
      return { ...dados, selecionadas, rascunho: { ...dados.rascunho, ajustes }, erroSalvar: null };
    });
  }

  function novoChat() {
    if (turnos.length && !window.confirm(alteracoesPendentes
      ? "Iniciar um novo chat? A conversa e os ajustes não salvos serão descartados."
      : "Iniciar um novo chat? A conversa atual será descartada.")) return;
    try {
      sessionStorage.removeItem(CHAVE_SESSAO);
    } catch {
      // Sem armazenamento disponível, não há o que limpar.
    }
    escrever({ projeto: null });
    aoCriarChat();
  }

  async function salvar(indice: number, itens: ItemOrcamento[]) {
    const turno = turnos[indice];
    if (turno.tipo !== "pronto" || !empresa || salvando) return;
    setSalvando(true);
    atualizarProjeto(indice, (dados) => ({ ...dados, erroSalvar: null }));
    const { resultado, selecionadas, rascunho } = turno;
    try {
      const id = await salvarOrcamento(empresa.id, {
        nome: rascunho.nome.trim(),
        pedido: resultado.pedido,
        markdown: resultado.markdown,
        itens,
        obrasReferencia: resultado.semelhantes
          .filter((s) => selecionadas.has(s.obra.id))
          .map((s) => ({ id: s.obra.id, similaridade: s.similaridade })),
      });
      router.push(rotas.historico(id));
    } catch (e) {
      atualizarProjeto(indice, (dados) => ({
        ...dados,
        erroSalvar: e instanceof Error ? e.message : "Não foi possível salvar o orçamento.",
      }));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <title>Planejar orçamento | TRAÇO</title>
      <div className={`flex w-full min-w-0 gap-6 ${ultimoTurno ? "h-[calc(100dvh-7rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[26rem] md:h-[calc(100dvh-4rem)]" : ""}`}>
      <div className={`mx-auto flex w-full min-w-0 max-w-3xl flex-col ${ultimoTurno ? "" : "gap-6 pt-2 sm:pt-[8vh]"}`}>
        <header className={ultimoTurno ? "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border pb-3" : "sm:text-center"}>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Planejar orçamento</h1>
          {ultimoTurno ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={botao.secundario} disabled={salvando} onClick={novoChat}>
                <MessageSquarePlus aria-hidden="true" className="size-4" />
                Novo chat
              </button>
              <button
                type="button"
                className={botao.secundario}
                disabled={ultimoProjeto < 0}
                aria-haspopup="dialog"
                onClick={(e) => abrirPainel(e, ultimoProjeto)}
              >
                <PanelRightOpen aria-hidden="true" className="size-4" />
                Dados do projeto
              </button>
            </div>
          ) : (
            <p className="mx-auto mt-2 max-w-prose text-muted">
              Descreva o pedido do cliente por texto, arquivo ou áudio. O TRAÇO busca obras semelhantes no acervo e monta a base do orçamento; você revisa e ajusta antes de salvar.
            </p>
          )}
        </header>

        {ultimoTurno ? (
          <div ref={conversa} role="log" aria-label="Conversa com o TRAÇO" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-5">
            <ol className="flex flex-col gap-7 px-1">
              {turnos.map((turno, indice) => (
                <li key={indice} className="flex min-w-0 flex-col gap-4">
                  <div className="ml-auto w-fit max-w-[90%] rounded-lg rounded-br-sm bg-primary-soft px-4 py-3 text-foreground">
                    <span className="sr-only">Você</span>
                    {turno.pedido ? <p className="whitespace-pre-wrap wrap-anywhere">{turno.pedido}</p> : null}
                    {turno.anexos.map((anexo, posicao) => (
                      <p key={`${anexo}-${posicao}`} className={`flex items-start gap-2 text-xs text-muted ${turno.pedido || posicao ? "mt-2" : ""}`}>
                        <Paperclip className="size-4 shrink-0" aria-hidden="true" />
                        <span className="wrap-anywhere">{anexo}</span>
                      </p>
                    ))}
                  </div>
                  <div className="flex min-w-0 flex-col gap-2">
                    <p className="text-xs font-semibold text-muted">TRAÇO</p>
                    {turno.tipo === "processando" ? (
                      <div role="status" className="flex flex-col gap-3">
                        <p className="flex items-center gap-2 text-muted">
                          <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                          Lendo o pedido e buscando obras semelhantes no acervo…
                        </p>
                        <div aria-hidden="true" className="flex flex-col gap-2 motion-safe:animate-pulse">
                          <div className="h-3 w-4/5 rounded bg-surface-muted" />
                          <div className="h-3 w-3/5 rounded bg-surface-muted" />
                          <div className="h-10 w-48 rounded-md bg-surface-muted" />
                        </div>
                      </div>
                    ) : turno.tipo === "erro" ? (
                      <Alerta tom="danger" titulo="Não consegui processar o pedido">
                        <p>{turno.mensagem}</p>
                        {turno.lacunas.length ? <p className="mt-1">Você pode incluir {turno.lacunas.join(", ")}.</p> : null}
                      </Alerta>
                    ) : (
                      <div className="flex flex-col gap-3 wrap-anywhere">
                        {turno.resultado.entendimento ? <p className="font-medium">{turno.resultado.entendimento}</p> : null}
                        {turno.resultado.respostaIa ? (
                          <>
                            <TextoDaIa texto={turno.resultado.respostaIa} />
                            <p className="text-xs text-muted">Valores marcados como estimativa não vêm de obras do acervo.</p>
                          </>
                        ) : (
                          <p>
                            {turno.resultado.semelhantes.length
                              ? `Encontrei ${turno.resultado.semelhantes.length} obras semelhantes no acervo.`
                              : "Não encontrei obras semelhantes a este pedido."}
                            {turno.resultado.entendimento === null ? " A busca foi feita pela leitura automática do pedido." : ""}
                          </p>
                        )}
                        {turno.resultado.lacunas.length ? (
                          <p className="text-sm text-muted">Para refinar a busca, inclua {turno.resultado.lacunas.join(", ")} com a descrição da obra.</p>
                        ) : null}
                        {turno.resultado.semelhantes.length ? (
                          <p className="text-sm text-muted">
                            Pré-selecionamos as {turno.selecionadas.size} mais parecidas.
                          </p>
                        ) : (
                          <p className="text-sm text-muted">
                            O acervo não tem obras semelhantes a este pedido. <Link href={rotas.obras()} className="inline-flex min-h-10 items-center font-medium text-primary-text underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Importe obras anteriores</Link> para ter referências.
                          </p>
                        )}
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={(e) => abrirPainel(e, indice)}
                          className={`${botao.primario} self-start`}
                        >
                          <PanelRightOpen aria-hidden="true" className="size-4" />
                          Revisar obras e montar orçamento
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        <div className={ultimoTurno ? "shrink-0 border-t border-border pt-3" : ""}>
          <CampoPedido
            empresaId={empresa?.id}
            texto={texto}
            aoMudarTexto={setTexto}
            arquivos={arquivos}
            aoEscolherArquivos={escolherArquivos}
            erro={erroArquivo}
            ocupado={ocupado}
            centralizado={!ultimoTurno}
            exemplos={EXEMPLOS}
            aoEnviar={(pedido) => void enviar(pedido)}
          />
        </div>
      </div>

      {painel && projeto?.tipo === "pronto" ? (
        <PainelDoProjeto
          key={painel.indice}
          dados={projeto}
          aberto={painel.aberto}
          abaInicial={projeto.selecionadas.size ? "calculadora" : "ranking"}
          empresaId={empresa?.id}
          salvando={salvando}
          aoAlternarReferencia={(id) => alternarReferencia(painel.indice, id)}
          aoMudarRascunho={(rascunho) => atualizarProjeto(painel.indice, (dados) => ({ ...dados, rascunho }))}
          aoSalvar={(itens) => void salvar(painel.indice, itens)}
          aoFechar={() => escrever({ projeto: null })}
          aoRestaurarFoco={() => botaoDoPainel.current?.focus()}
        />
      ) : null}
      </div>
    </>
  );
}
