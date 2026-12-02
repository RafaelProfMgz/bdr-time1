export interface OpcoesWav {
  formato?: number;
  canais?: number;
  taxa?: number;
  bits?: number;
  /** Tamanho declarado no chunk `data`; o padrão é o dos bytes enviados. */
  tamanhoDeclarado?: number;
}

/** WAV de teste: o PCM é preenchido com um padrão fixo, sem áudio real. */
export function montarWav(pcm: Buffer | number, opcoes: OpcoesWav = {}): Buffer {
  const dados = typeof pcm === "number" ? Buffer.alloc(pcm, 1) : pcm;
  const { formato = 1, canais = 1, taxa = 16_000, bits = 16, tamanhoDeclarado = dados.length } = opcoes;
  const cabecalho = Buffer.alloc(44);
  cabecalho.write("RIFF", 0, "latin1");
  cabecalho.writeUInt32LE(36 + dados.length, 4);
  cabecalho.write("WAVEfmt ", 8, "latin1");
  cabecalho.writeUInt32LE(16, 16);
  cabecalho.writeUInt16LE(formato, 20);
  cabecalho.writeUInt16LE(canais, 22);
  cabecalho.writeUInt32LE(taxa, 24);
  cabecalho.writeUInt32LE(taxa * canais * (bits / 8), 28);
  cabecalho.writeUInt16LE(canais * (bits / 8), 32);
  cabecalho.writeUInt16LE(bits, 34);
  cabecalho.write("data", 36, "latin1");
  cabecalho.writeUInt32LE(tamanhoDeclarado, 40);
  return Buffer.concat([cabecalho, dados]);
}
