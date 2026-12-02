export interface TextoDoPedido {
  texto: string;
}

/** Serviço privado de processamento (`workers/processamento`). */
export interface Processamento {
  /** `extensao` já validada, com ponto (`.pdf`). Lança `ArquivoInvalido` ou `ProcessamentoIndisponivel`. */
  texto(extensao: string, conteudo: Buffer): Promise<TextoDoPedido>;
}

/** Transcrição de fala em português. Lança `TranscricaoIndisponivel` quando o provedor não responde. */
export interface Transcritor {
  /** `pcm`: 16 kHz, 16 bits, mono, já validado. Devolve o texto reconhecido, vazio se não houve fala. */
  transcrever(pcm: Buffer): Promise<string>;
}

export interface ConfigProcessamento {
  /** Termina em `/`. Ausente: o serviço está indisponível. */
  url?: string;
  timeoutTextoMs: number;
}
