"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { botao, card } from "@/components/ui";
import { FORMATOS_ACEITOS, transcreverAudio } from "@/lib/servico";

const DURACAO_MAXIMA_S = 5 * 60;

type Gravacao =
  | { tipo: "parado" }
  | { tipo: "gravando"; segundos: number }
  | { tipo: "transcrevendo" };

function formatoDoGravador(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
}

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
  arquivo,
  aoEscolherArquivo,
  erro,
  ocupado,
  centralizado,
  exemplos,
  aoEnviar,
}: {
  empresaId: string | undefined;
  texto: string;
  aoMudarTexto: (texto: string) => void;
  arquivo: File | null;
  aoEscolherArquivo: (arquivo: File | null) => void;
  erro: string | null;
  ocupado: boolean;
  centralizado: boolean;
  exemplos: string[];
  aoEnviar: () => void;
}) {
  const inputArquivo = useRef<HTMLInputElement>(null);
  const areaTexto = useRef<HTMLTextAreaElement>(null);
  const gravador = useRef<MediaRecorder | null>(null);
  const [gravacao, setGravacao] = useState<Gravacao>({ tipo: "parado" });
  const [erroAudio, setErroAudio] = useState<string | null>(null);
  const textoAtual = useRef(texto);
  useEffect(() => {
    textoAtual.current = texto;
  }, [texto]);

  // Conta o tempo e para sozinho no limite.
  useEffect(() => {
    if (gravacao.tipo !== "gravando") return;
    const relogio = setInterval(() => {
      setGravacao((g) => (g.tipo === "gravando" ? { tipo: "gravando", segundos: g.segundos + 1 } : g));
    }, 1000);
    return () => clearInterval(relogio);
  }, [gravacao.tipo]);

  useEffect(() => {
    if (gravacao.tipo === "gravando" && gravacao.segundos >= DURACAO_MAXIMA_S) gravador.current?.stop();
  }, [gravacao]);

  // Solta o microfone se a tela for fechada no meio da gravação.
  useEffect(() => () => gravador.current?.stream.getTracks().forEach((t) => t.stop()), []);

  async function iniciarGravacao() {
    setErroAudio(null);
    if (!empresaId) return;
    const formato = formatoDoGravador();
    if (!navigator.mediaDevices?.getUserMedia || formato === undefined) {
      setErroAudio("Este navegador não grava áudio. Use o Chrome, o Edge ou o Firefox atualizados.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setErroAudio("Sem acesso ao microfone. Libere a permissão no navegador e tente de novo.");
      return;
    }
    const partes: Blob[] = [];
    const rec = new MediaRecorder(stream, { mimeType: formato });
    rec.ondataavailable = (e) => {
      if (e.data.size) partes.push(e.data);
    };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      gravador.current = null;
      setGravacao({ tipo: "transcrevendo" });
      try {
        const falado = await transcreverAudio(empresaId, new Blob(partes, { type: rec.mimeType }));
        const atual = textoAtual.current.trim();
        aoMudarTexto(atual ? `${atual}\n${falado}` : falado);
        toast.success("Áudio transcrito. Confira o texto antes de buscar.");
        areaTexto.current?.focus();
      } catch (e) {
        setErroAudio(e instanceof Error ? e.message : "Não foi possível transcrever o áudio.");
      } finally {
        setGravacao({ tipo: "parado" });
      }
    };
    gravador.current = rec;
    rec.start();
    setGravacao({ tipo: "gravando", segundos: 0 });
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

  function removerArquivo() {
    aoEscolherArquivo(null);
    if (inputArquivo.current) inputArquivo.current.value = "";
  }

  const gravando = gravacao.tipo === "gravando";
  const transcrevendo = gravacao.tipo === "transcrevendo";
  const podeEnviar = !ocupado && gravacao.tipo === "parado" && Boolean(texto.trim() || arquivo);
  const iconeBotao = "inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border-input bg-surface text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";

  const formulario = (
    <form onSubmit={enviar} className="no-print flex w-full flex-col gap-2">
      <div className={`${card} flex flex-col gap-2 p-3 focus-within:border-ring ${centralizado ? "rounded-2xl" : ""}`}>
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
          className={`w-full resize-none bg-transparent px-1 py-1 outline-none placeholder:text-muted/75 ${centralizado ? "min-h-32 text-base" : "min-h-12"}`}
          aria-describedby="dica-pedido"
        />

        {arquivo ? (
          <div className="flex items-center gap-2 self-start rounded-md bg-surface-muted px-2 py-1 text-xs">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-4 shrink-0 text-muted">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
              <path d="M14 3v5h5" />
            </svg>
            <span className="max-w-64 truncate font-mono" title={arquivo.name}>
              {arquivo.name}
            </span>
            <button type="button" onClick={removerArquivo} className={botao.fantasma} aria-label={`Remover ${arquivo.name}`}>
              Remover
            </button>
          </div>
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
              aria-label="Arquivo do pedido (PDF, XLSX, CSV, TXT ou MD)"
              onChange={(e) => aoEscolherArquivo(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              onClick={() => inputArquivo.current?.click()}
              disabled={ocupado || gravando || transcrevendo}
              className={iconeBotao}
              aria-label="Anexar arquivo (PDF, XLSX, CSV, TXT ou MD)"
              title="Anexar arquivo (PDF, XLSX, CSV, TXT ou MD)"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-5">
                <path d="m21 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />
              </svg>
            </button>
            {gravando ? (
              <button
                type="button"
                onClick={() => gravador.current?.stop()}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-danger px-3 text-sm font-medium text-danger hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                aria-label="Parar gravação e transcrever"
              >
                <span className="size-2.5 rounded-full motion-safe:animate-pulse bg-danger" aria-hidden="true" />
                <span className="tabular-nums">{tempo(gravacao.segundos)}</span>
                Parar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void iniciarGravacao()}
                disabled={ocupado || transcrevendo || !empresaId}
                className={iconeBotao}
                aria-label="Gravar áudio e converter em texto"
                title="Gravar áudio e converter em texto"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-5">
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </svg>
              </button>
            )}
            {transcrevendo ? (
              <span role="status" className="text-xs text-muted">
                Transcrevendo o áudio…
              </span>
            ) : null}
          </div>
          <button type="submit" disabled={!podeEnviar} className={`${botao.primario} h-11`}>
            {ocupado ? "Buscando…" : (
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
        Anexe PDF com texto selecionável, XLSX, CSV, TXT ou MD (até 10 MB) ou grave um áudio. Tudo é lido no
        servidor do Traço.
      </p>
      {erro || erroAudio ? (
        <p role="alert" className="text-xs text-danger">
          {erro ?? erroAudio}
        </p>
      ) : null}
      {centralizado ? (
        <div className="mt-2 flex flex-col gap-2">
          <p id="titulo-exemplos" className="text-xs font-medium text-muted sm:text-center">Ou comece por um exemplo:</p>
          <ul aria-labelledby="titulo-exemplos" className="flex flex-col gap-2">
            {exemplos.map((ex) => (
              <li key={ex}>
                <button
                  type="button"
                  onClick={() => {
                    aoMudarTexto(ex);
                    areaTexto.current?.focus();
                  }}
                  className="block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-left text-sm leading-snug hover:border-border-input hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {ex}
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
