import { ArquivoInvalido } from "./pedido";

export const TAXA_AMOSTRAGEM = 16_000;
export const DURACAO_MAXIMA_S = 5 * 60;
const BYTES_POR_SEGUNDO = TAXA_AMOSTRAGEM * 2;

export const MENSAGEM_WAV_INVALIDO = "Áudio em formato não aceito. Envie WAV PCM de 16 kHz, 16 bits e mono.";
export const MENSAGEM_AUDIO_LONGO = "Áudio maior que 5 minutos. Grave um trecho menor.";
export const MENSAGEM_SEM_AUDIO = "Nenhum áudio recebido.";
export const MENSAGEM_SEM_FALA = "Nenhuma fala foi reconhecida. Grave novamente.";

/** Valida o cabeçalho WAV (PCM, 16 kHz, mono, 16 bits) e devolve só as amostras. */
export function extrairPcm(wav: Buffer): Buffer {
  if (wav.length < 12 || wav.toString("latin1", 0, 4) !== "RIFF" || wav.toString("latin1", 8, 12) !== "WAVE") {
    throw new ArquivoInvalido(MENSAGEM_WAV_INVALIDO);
  }
  let formatoValido = false;
  let posicao = 12;
  while (posicao + 8 <= wav.length) {
    const id = wav.toString("latin1", posicao, posicao + 4);
    const tamanho = wav.readUInt32LE(posicao + 4);
    const inicio = posicao + 8;
    if (id === "fmt ") {
      if (tamanho < 16 || inicio + 16 > wav.length) break;
      formatoValido = wav.readUInt16LE(inicio) === 1 && wav.readUInt16LE(inicio + 2) === 1
        && wav.readUInt32LE(inicio + 4) === TAXA_AMOSTRAGEM && wav.readUInt16LE(inicio + 14) === 16;
      if (!formatoValido) break;
    } else if (id === "data") {
      if (!formatoValido) break;
      const fim = Math.min(inicio + tamanho, wav.length);
      const pcm = wav.subarray(inicio, fim - ((fim - inicio) % 2));
      if (pcm.length === 0) throw new ArquivoInvalido(MENSAGEM_SEM_AUDIO);
      if (pcm.length > DURACAO_MAXIMA_S * BYTES_POR_SEGUNDO) throw new ArquivoInvalido(MENSAGEM_AUDIO_LONGO);
      return pcm;
    }
    posicao = inicio + tamanho + (tamanho % 2);
  }
  throw new ArquivoInvalido(MENSAGEM_WAV_INVALIDO);
}
