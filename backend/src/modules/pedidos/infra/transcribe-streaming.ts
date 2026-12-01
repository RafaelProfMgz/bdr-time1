import { StartStreamTranscriptionCommand, TranscribeStreamingClient } from "@aws-sdk/client-transcribe-streaming";
import { logger } from "../../../infra/logging/log";
import type { Transcritor } from "../application/portas";
import { TAXA_AMOSTRAGEM } from "../domain/audio";
import { TranscricaoIndisponivel } from "../domain/pedido";

/** 100 ms de PCM 16 kHz, 16 bits: a AWS recomenda blocos de 50 a 200 ms. */
export const BYTES_POR_BLOCO = TAXA_AMOSTRAGEM * 2 / 10;

export interface ConfigTranscribe {
  region: string;
  timeoutMs: number;
}

interface EventoDeAudio {
  AudioEvent: { AudioChunk: Uint8Array };
}

interface ResultadoDaTranscricao {
  IsPartial?: boolean;
  Alternatives?: Array<{ Transcript?: string }>;
}

/** Parte do cliente do SDK que o adaptador usa; os testes entregam um cliente falso. */
export interface ClienteTranscribe {
  send(comando: StartStreamTranscriptionCommand, opcoes: { abortSignal: AbortSignal }): Promise<{
    TranscriptResultStream?: AsyncIterable<{ TranscriptEvent?: { Transcript?: { Results?: ResultadoDaTranscricao[] } } }>;
  }>;
}

async function* blocos(pcm: Buffer): AsyncGenerator<EventoDeAudio> {
  for (let inicio = 0; inicio < pcm.length; inicio += BYTES_POR_BLOCO) {
    yield { AudioEvent: { AudioChunk: pcm.subarray(inicio, inicio + BYTES_POR_BLOCO) } };
  }
}

/**
 * Amazon Transcribe Streaming (pt-BR, PCM). Credenciais pela cadeia padrão do SDK (função IAM da tarefa).
 * Qualquer falha do provedor vira `TranscricaoIndisponivel`; nem o áudio nem o texto vão para o log.
 */
export class TranscribeStreaming implements Transcritor {
  private cliente: ClienteTranscribe | undefined;

  constructor(private readonly config: ConfigTranscribe, cliente?: ClienteTranscribe) {
    this.cliente = cliente;
  }

  async transcrever(pcm: Buffer): Promise<string> {
    const inicio = performance.now();
    try {
      const comando = new StartStreamTranscriptionCommand({
        LanguageCode: "pt-BR",
        MediaEncoding: "pcm",
        MediaSampleRateHertz: TAXA_AMOSTRAGEM,
        AudioStream: blocos(pcm),
      });
      const resposta = await this.obterCliente().send(comando, { abortSignal: AbortSignal.timeout(this.config.timeoutMs) });
      const trechos: string[] = [];
      for await (const evento of resposta.TranscriptResultStream ?? []) {
        for (const resultado of evento.TranscriptEvent?.Transcript?.Results ?? []) {
          const texto = resultado.IsPartial ? undefined : resultado.Alternatives?.[0]?.Transcript?.trim();
          if (texto) trechos.push(texto);
        }
      }
      return trechos.join(" ");
    } catch (erro) {
      logger.warn({
        message: "Falha ao consultar o Amazon Transcribe",
        motivo: erro instanceof Error ? erro.name : "desconhecido",
        duration_ms: Math.round(performance.now() - inicio),
      }, "Pedidos");
      throw new TranscricaoIndisponivel();
    }
  }

  private obterCliente(): ClienteTranscribe {
    this.cliente ??= new TranscribeStreamingClient({ region: this.config.region }) as unknown as ClienteTranscribe;
    return this.cliente;
  }
}
