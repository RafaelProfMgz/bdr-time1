"use client";

import { CornerDownRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { BarrasDoLogo } from "@/components/guia/BarrasDoLogo";
import { botao, card } from "@/components/ui";
import { FORMATOS_ACEITOS, MAXIMO_ANEXOS } from "@/lib/servico";
import { iniciarCapturaDeVoz, type CapturaDeVoz } from "@/lib/voz";

const DURACAO_MAXIMA_S = 5 * 60;

type Gravacao =
  | { tipo: "parado" }
  | { tipo: "preparando" }
  | { tipo: "gravando"; segundos: number }
  | { tipo: "transcrevendo" };

function tempo(segundos: number) {
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
}

/**
 * Entrada do pedido no estilo conversa com IA (M6). Sem conversa, é uma caixa grande no centro;
 * depois do primeiro pedido, vira a caixa de refinamento abaixo da resposta.
 */
export function CampoPedido({
  empresaId,
  texto,
  aoMudarTexto,
  arquivos,
  aoEscolherArquivos,
  erro,
  ocupado,
  centralizado,
  exemplos,
  aoEnviar,
}: {
  empresaId: string | undefined;
  texto: string;
  aoMudarTexto: (texto: string) => void;
  arquivos: File[];
  aoEscolherArquivos: (arquivos: File[]) => void;
  erro: string | null;
  ocupado: boolean;
  centralizado: boolean;
  exemplos: string[];
  aoEnviar: (pedido?: string) => void;
}) {
  const inputArquivo = useRef<HTMLInputElement>(null);
  const areaTexto = useRef<HTMLTextAreaElement>(null);
  const captura = useRef<CapturaDeVoz | null>(null);
  const solicitacao = useRef<AbortController | null>(null);
  const [gravacao, setGravacao] = useState<Gravacao>({ tipo: "parado" });
  const [erroAudio, setErroAudio] = useState<string | null>(null);
  const textoAtual = useRef(texto);
  const enviarAtual = useRef(aoEnviar);
  useEffect(() => {
    textoAtual.current = texto;
    enviarAtual.current = aoEnviar;
  }, [texto, aoEnviar]);

  const pararGravacao = useCallback(() => {
    if (!captura.current) return;
    setGravacao({ tipo: "transcrevendo" });
    captura.current.parar();
  }, []);

  // Conta o tempo e para sozinho no limite.
  useEffect(() => {
    if (gravacao.tipo !== "gravando") return;
    const relogio = setInterval(() => {
      setGravacao((g) => (g.tipo === "gravando" ? { tipo: "gravando", segundos: g.segundos + 1 } : g));
    }, 1000);
    return () => clearInterval(relogio);
  }, [gravacao.tipo]);

  useEffect(() => {
    if (gravacao.tipo === "gravando" && gravacao.segundos >= DURACAO_MAXIMA_S) pararGravacao();
  }, [gravacao, pararGravacao]);

  useEffect(() => () => solicitacao.current?.abort(), []);

  async function iniciarGravacao() {
    if (!empresaId || ocupado || solicitacao.current) return;
    const controle = new AbortController();
    solicitacao.current = controle;
    setErroAudio(null);
    setGravacao({ tipo: "preparando" });

    function finalizar() {
      captura.current = null;
      solicitacao.current = null;
      setGravacao({ tipo: "parado" });
    }

    function falhar(mensagem: string) {
      if (controle.signal.aborted) return;
      finalizar();
      setErroAudio(mensagem);
    }

    try {
      const voz = await iniciarCapturaDeVoz(empresaId, controle.signal, {
        aoTranscrever: () => setGravacao({ tipo: "transcrevendo" }),
        aoFalhar: falhar,
        aoConcluir: (falado) => {
          if (controle.signal.aborted) return;
          if (!falado.trim()) {
            falhar("Nenhuma fala foi reconhecida. Grave novamente.");
            return;
          }
          const pedido = [textoAtual.current.trim(), falado.trim()].filter(Boolean).join("\n");
          finalizar();
          aoMudarTexto(pedido);
          enviarAtual.current(pedido);
        },
      });
      if (voz && solicitacao.current === controle && !controle.signal.aborted) {
        captura.current = voz;
        setGravacao({ tipo: "gravando", segundos: 0 });
      }
    } catch (erro) {
      falhar(erro instanceof Error ? erro.message : "Não foi possível iniciar a gravação.");
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (gravacao.tipo === "parado") aoEnviar();
  }

  function aoTeclar(e: KeyboardEvent<HTMLTextAreaElement>) {
    const toque = window.matchMedia("(pointer: coarse)").matches;
    if (e.key === "Enter" && !e.shiftKey && !toque) {
      e.preventDefault();
      if (gravacao.tipo === "parado") aoEnviar();
    }
  }

  function removerArquivo(indice: number) {
    aoEscolherArquivos(arquivos.filter((_, posicao) => posicao !== indice));
    if (inputArquivo.current) inputArquivo.current.value = "";
  }

  function escolherArquivos(escolhidos: FileList | null) {
    aoEscolherArquivos([...arquivos, ...(escolhidos ?? [])]);
    if (inputArquivo.current) inputArquivo.current.value = "";
  }

  const gravando = gravacao.tipo === "gravando";
  const transcrevendo = gravacao.tipo === "transcrevendo";
  const preparando = gravacao.tipo === "preparando";
  const podeEnviar = !ocupado && gravacao.tipo === "parado" && Boolean(texto.trim() || arquivos.length);
  const iconeBotao = "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium border-border-input bg-surface text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";

  const formulario = (
    <form onSubmit={enviar} className="no-print flex w-full flex-col gap-2">
      <div className={`${card} flex flex-col gap-2 transition-[border-color,box-shadow] duration-150 ease-out focus-within:border-ring focus-within:shadow-[0_0_0_4px_color-mix(in_srgb,var(--ring)_22%,transparent)] ${centralizado ? "campo-prancheta p-4 sm:p-5" : "p-3"}`}>
        <label htmlFor="pedido" className="sr-only">
          {centralizado ? "Pedido do cliente" : "Novo pedido ou pedido refinado"}
        </label>
        <textarea
          ref={areaTexto}
          id="pedido"
          rows={centralizado ? 5 : 2}
          value={texto}
          onChange={(e) => aoMudarTexto(e.target.value)}
          onKeyDown={aoTeclar}
          disabled={transcrevendo}
          placeholder={
            centralizado
              ? "Descreva o pedido do cliente. Ex.: armazém graneleiro de 4.800 m², 60 mil t, Sorriso/MT, estaca hélice contínua"
              : "Refine o pedido ou descreva um novo"
          }
          className={`w-full resize-none bg-transparent px-1 py-1 outline-none placeholder:text-muted/75 ${centralizado ? "min-h-36 text-lg leading-relaxed" : "min-h-12"}`}
          aria-describedby="dica-pedido"
        />

        {arquivos.length ? (
          <ul aria-label="Arquivos anexados" className="flex flex-wrap gap-2">
            {arquivos.map((arquivo, indice) => (
              <li key={`${arquivo.name}-${indice}`} className="flex items-center gap-2 rounded-md bg-surface-muted px-2 py-1 text-xs">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-4 shrink-0 text-muted">
                  <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                  <path d="M14 3v5h5" />
                </svg>
                <span className="max-w-64 truncate font-mono" title={arquivo.name}>
                  {arquivo.name}
                </span>
                <button type="button" onClick={() => removerArquivo(indice)} className={`${botao.fantasma} min-h-10`} aria-label={`Remover ${arquivo.name}`}>
                  Remover
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <input
              ref={inputArquivo}
              id="arquivo"
              type="file"
              accept={FORMATOS_ACEITOS.join(",")}
              className="sr-only"
              tabIndex={-1}
              multiple
              aria-label={`Arquivos do pedido (PDF, XLSX, XLS, XLSB, CSV, TXT ou MD, até ${MAXIMO_ANEXOS})`}
              onChange={(e) => escolherArquivos(e.target.files)}
            />
            <button
              type="button"
              onClick={() => inputArquivo.current?.click()}
              disabled={ocupado || gravando || transcrevendo || preparando || arquivos.length >= MAXIMO_ANEXOS}
              className={iconeBotao}
              aria-label={`Anexar arquivos (PDF, XLSX, XLS, XLSB, CSV, TXT ou MD, até ${MAXIMO_ANEXOS})`}
              title={`Anexar arquivos (PDF, XLSX, XLS, XLSB, CSV, TXT ou MD, até ${MAXIMO_ANEXOS})`}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-5">
                <path d="m21 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />
              </svg>
              <span className="hidden sm:inline">Anexar</span>
            </button>
            {gravando ? (
              <button
                type="button"
                onClick={pararGravacao}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-danger px-3 text-sm font-medium text-danger hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                aria-label="Parar gravação e enviar pedido"
              >
                <span className="size-2.5 rounded-full motion-safe:animate-pulse bg-danger" aria-hidden="true" />
                <span className="tabular-nums">{tempo(gravacao.segundos)}</span>
                Parar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void iniciarGravacao()}
                disabled={ocupado || transcrevendo || preparando || !empresaId}
                className={iconeBotao}
                aria-label="Gravar áudio e converter em texto"
                title="Gravar áudio e converter em texto"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-5">
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </svg>
                <span className="hidden sm:inline">Gravar áudio</span>
              </button>
            )}
            {transcrevendo || preparando ? (
              <span role="status" className="text-xs text-muted">
                {preparando ? "Ativando o microfone…" : "Transcrevendo o áudio…"}
              </span>
            ) : null}
          </div>
          <button type="submit" disabled={!podeEnviar} aria-busy={ocupado || undefined} className={`${botao.primario} h-11`}>
            {ocupado ? (
              <>
                <BarrasDoLogo montando className="scale-75" />
                Buscando…
              </>
            ) : (
              <>
                <span className="sm:hidden">Buscar obras</span>
                <span className="hidden sm:inline">Buscar obras semelhantes</span>
              </>
            )}
          </button>
        </div>
      </div>

      <p id="dica-pedido" className={`text-xs text-muted ${centralizado ? "sm:text-center" : ""}`}>
        <span className="hidden pointer-fine:inline">Enter envia, Shift + Enter quebra a linha. </span>
        Escreva, anexe até {MAXIMO_ANEXOS} arquivos (PDF com texto selecionável, XLSX, XLS, XLSB, CSV, TXT ou MD, até 10 MB cada) ou grave um áudio: ao parar, o TRAÇO transcreve e envia o pedido.
      </p>
      {erro || erroAudio ? (
        <p role="alert" className="text-xs text-danger">
          {erro ?? erroAudio}
        </p>
      ) : null}
      {centralizado ? (
        <div className="mt-2 flex flex-col gap-2">
          <p id="titulo-exemplos" className="text-sm text-muted">Ou comece por um exemplo:</p>
          <ul aria-labelledby="titulo-exemplos" className="grid gap-2 md:grid-cols-3">
            {exemplos.map((ex) => (
              <li key={ex}>
                <button
                  type="button"
                  onClick={() => {
                    aoMudarTexto(ex);
                    areaTexto.current?.focus();
                  }}
                  className="group flex h-full min-h-11 w-full items-start gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left text-sm leading-snug transition-colors duration-150 ease-out hover:border-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <CornerDownRight aria-hidden="true" strokeWidth={1.75} className="mt-0.5 size-4 shrink-0 text-muted group-hover:text-primary-text" />
                  <span>{ex}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </form>
  );

  return formulario;
}
