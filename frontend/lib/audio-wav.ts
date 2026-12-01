/** Gravação em WAV PCM de 16 kHz, 16 bits e mono: o formato que a API envia ao Amazon Transcribe. */

export const TAXA_PCM = 16_000;

const CODIGO_DO_WORKLET = `
class CapturaPcm extends AudioWorkletProcessor {
  process(entradas) {
    const canal = entradas[0] && entradas[0][0];
    if (canal) this.port.postMessage(canal.slice(0));
    return true;
  }
}
registerProcessor("captura-pcm", CapturaPcm);
`;

export type GravadorWav = {
  /** Encerra a captura e devolve o WAV. */
  parar: () => Promise<Blob>;
  /** Encerra a captura e descarta o áudio. */
  cancelar: () => void;
};

/** Média das amostras de cada janela da taxa de origem para a de 16 kHz, em inteiros de 16 bits. */
export function reamostrar(amostras: Float32Array, taxaOrigem: number): Int16Array<ArrayBuffer> {
  const razao = taxaOrigem / TAXA_PCM;
  const saida = new Int16Array(Math.floor(amostras.length / razao));
  for (let i = 0; i < saida.length; i++) {
    const fim = Math.min(Math.ceil((i + 1) * razao), amostras.length);
    let soma = 0;
    let quantidade = 0;
    for (let j = Math.floor(i * razao); j < fim; j++) {
      soma += amostras[j];
      quantidade++;
    }
    const valor = Math.max(-1, Math.min(1, quantidade ? soma / quantidade : 0));
    saida[i] = valor < 0 ? valor * 0x8000 : valor * 0x7fff;
  }
  return saida;
}

export function codificarWav(pcm: Int16Array<ArrayBuffer>): Blob {
  const bytes = pcm.length * 2;
  const cabecalho = new DataView(new ArrayBuffer(44));
  const texto = (posicao: number, valor: string) => {
    for (let i = 0; i < valor.length; i++) cabecalho.setUint8(posicao + i, valor.charCodeAt(i));
  };
  texto(0, "RIFF");
  cabecalho.setUint32(4, 36 + bytes, true);
  texto(8, "WAVEfmt ");
  cabecalho.setUint32(16, 16, true);
  cabecalho.setUint16(20, 1, true);
  cabecalho.setUint16(22, 1, true);
  cabecalho.setUint32(24, TAXA_PCM, true);
  cabecalho.setUint32(28, TAXA_PCM * 2, true);
  cabecalho.setUint16(32, 2, true);
  cabecalho.setUint16(34, 16, true);
  texto(36, "data");
  cabecalho.setUint32(40, bytes, true);
  return new Blob([cabecalho, pcm], { type: "audio/wav" });
}

function juntar(partes: Float32Array[]): Float32Array {
  const todas = new Float32Array(partes.reduce((total, parte) => total + parte.length, 0));
  let posicao = 0;
  for (const parte of partes) {
    todas.set(parte, posicao);
    posicao += parte.length;
  }
  return todas;
}

/** Captura o microfone com o AudioWorklet e, onde ele não existe, com o ScriptProcessor. */
export async function iniciarGravadorWav(stream: MediaStream): Promise<GravadorWav> {
  const contexto = new AudioContext();
  const partes: Float32Array[] = [];
  let desligar = () => {};
  try {
    const fonte = contexto.createMediaStreamSource(stream);
    let carregado = false;
    if (contexto.audioWorklet) {
      const endereco = URL.createObjectURL(new Blob([CODIGO_DO_WORKLET], { type: "text/javascript" }));
      try {
        await contexto.audioWorklet.addModule(endereco);
        const no = new AudioWorkletNode(contexto, "captura-pcm", {
          numberOfOutputs: 0,
          channelCount: 1,
          channelCountMode: "explicit",
        });
        no.port.onmessage = ({ data }: MessageEvent<Float32Array>) => partes.push(data);
        fonte.connect(no);
        desligar = () => {
          no.port.onmessage = null;
          fonte.disconnect();
          no.disconnect();
        };
        carregado = true;
      } catch {
        carregado = false;
      } finally {
        URL.revokeObjectURL(endereco);
      }
    }
    if (!carregado) {
      const no = contexto.createScriptProcessor(4096, 1, 1);
      no.onaudioprocess = ({ inputBuffer }) => partes.push(inputBuffer.getChannelData(0).slice());
      fonte.connect(no);
      no.connect(contexto.destination);
      desligar = () => {
        no.onaudioprocess = null;
        fonte.disconnect();
        no.disconnect();
      };
    }
    if (contexto.state === "suspended") await contexto.resume();
  } catch (erro) {
    desligar();
    void contexto.close();
    throw erro;
  }

  const taxa = contexto.sampleRate;
  let encerrado = false;
  const encerrar = async () => {
    if (encerrado) return;
    encerrado = true;
    desligar();
    await contexto.close();
  };
  return {
    parar: async () => {
      await encerrar();
      return codificarWav(reamostrar(juntar(partes), taxa));
    },
    cancelar: () => void encerrar(),
  };
}
