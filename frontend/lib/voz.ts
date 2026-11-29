import { transcreverAudio } from "@/lib/servico";

const IDIOMA = "pt-BR";

type EventosDeVoz = {
  aoTranscrever: () => void;
  aoConcluir: (texto: string) => void;
  aoFalhar: (mensagem: string) => void;
};

type ReconhecimentoLocal = {
  lang: string;
  processLocally: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type ConstrutorLocal = {
  new (): ReconhecimentoLocal;
  available?: (opcoes: { langs: string[]; processLocally: boolean }) => Promise<string>;
};

export type CapturaDeVoz = { parar: () => void };

async function tentarCapturaLocal(sinal: AbortSignal, eventos: EventosDeVoz): Promise<CapturaDeVoz | null> {
  const navegador = window as Window & {
    SpeechRecognition?: ConstrutorLocal;
    webkitSpeechRecognition?: ConstrutorLocal;
  };
  const Reconhecimento = navegador.SpeechRecognition ?? navegador.webkitSpeechRecognition;
  if (!Reconhecimento?.available) return null;

  try {
    const estado = await Reconhecimento.available({ langs: [IDIOMA], processLocally: true });
    if (estado !== "available" || sinal.aborted) return null;
    const voz = new Reconhecimento();
    if (!("processLocally" in voz)) return null;
    voz.processLocally = true;
    voz.lang = IDIOMA;
    voz.continuous = true;

    let texto = "";
    let falhou = false;
    const cancelar = () => voz.abort();
    voz.onresult = ({ results }) => {
      texto = Array.from(results, (parte) => parte[0]?.transcript.trim() ?? "").filter(Boolean).join(" ");
    };
    voz.onerror = ({ error }) => {
      falhou = true;
      if (sinal.aborted) return;
      const mensagem = error === "not-allowed" || error === "service-not-allowed"
        ? "Libere o acesso ao microfone para gravar o pedido."
        : error === "no-speech" ? "Nenhuma fala foi reconhecida. Grave novamente."
          : "A transcrição do navegador falhou. Tente gravar novamente.";
      eventos.aoFalhar(mensagem);
    };
    voz.onend = () => {
      sinal.removeEventListener("abort", cancelar);
      if (!sinal.aborted && !falhou) eventos.aoConcluir(texto);
    };
    voz.start();
    sinal.addEventListener("abort", cancelar, { once: true });
    return { parar: () => voz.stop() };
  } catch {
    return null;
  }
}

/** Prefere o reconhecimento no dispositivo. O gravador do navegador usa o TRAÇO como alternativa. */
export async function iniciarCapturaDeVoz(
  empresa: string,
  sinal: AbortSignal,
  eventos: EventosDeVoz,
): Promise<CapturaDeVoz | null> {
  const local = await tentarCapturaLocal(sinal, eventos);
  if (local || sinal.aborted) return local;

  const formato = typeof MediaRecorder === "undefined" ? undefined
    : ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"]
      .find((tipo) => MediaRecorder.isTypeSupported(tipo));
  if (!navigator.mediaDevices?.getUserMedia || !formato) {
    throw new Error("Este navegador não oferece gravação de áudio. Você pode digitar o pedido.");
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new Error("Sem acesso ao microfone. Confira a permissão no navegador e tente novamente.");
  }
  const encerrar = () => stream.getTracks().forEach((faixa) => faixa.stop());
  if (sinal.aborted) {
    encerrar();
    return null;
  }

  try {
    const gravador = new MediaRecorder(stream, { mimeType: formato });
    const partes: Blob[] = [];
    gravador.ondataavailable = ({ data }) => {
      if (data.size) partes.push(data);
    };
    gravador.onerror = () => {
      sinal.removeEventListener("abort", encerrar);
      gravador.onstop = null;
      encerrar();
      if (!sinal.aborted) eventos.aoFalhar("A gravação falhou. Tente novamente.");
    };
    gravador.onstop = async () => {
      sinal.removeEventListener("abort", encerrar);
      encerrar();
      if (sinal.aborted) return;
      if (!partes.length) {
        eventos.aoFalhar("Nenhum áudio foi gravado. Tente novamente.");
        return;
      }
      eventos.aoTranscrever();
      try {
        const texto = await transcreverAudio(empresa, new Blob(partes, { type: gravador.mimeType }));
        if (!sinal.aborted) eventos.aoConcluir(texto);
      } catch (erro) {
        if (!sinal.aborted) eventos.aoFalhar(erro instanceof Error ? erro.message : "Não foi possível transcrever o áudio.");
      }
    };
    gravador.start();
    sinal.addEventListener("abort", encerrar, { once: true });
    return { parar: () => { if (gravador.state === "recording") gravador.stop(); } };
  } catch {
    encerrar();
    throw new Error("Não foi possível iniciar a gravação. Tente novamente.");
  }
}
