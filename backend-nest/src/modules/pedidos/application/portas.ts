export interface TextoDoPedido {
  texto: string;
}

/** Serviço privado de processamento (`services/processamento`). */
export interface Processamento {
  /** `extensao` já validada, com ponto (`.pdf`). Lança `ArquivoInvalido` ou `ProcessamentoIndisponivel`. */
  texto(extensao: string, conteudo: Buffer): Promise<TextoDoPedido>;
  transcrever(conteudo: Buffer): Promise<TextoDoPedido>;
}

export interface ConfigProcessamento {
  /** Termina em `/`. Ausente: o serviço está indisponível. */
  url?: string;
  timeoutTextoMs: number;
  timeoutTranscricaoMs: number;
}
