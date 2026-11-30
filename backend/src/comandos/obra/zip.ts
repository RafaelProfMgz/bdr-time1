import { inflateRawSync } from "node:zlib";

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const LIMITE_DESCOMPRIMIDO = 1024 * 1024 * 1024;

interface Entrada {
  metodo: number;
  tamanhoComprimido: number;
  tamanho: number;
  deslocamento: number;
}

/** Leitor mínimo de ZIP (sem ZIP64 nem criptografia) para OOXML, só com `node:zlib`. */
export class Zip {
  private readonly entradas = new Map<string, Entrada>();

  constructor(private readonly dados: Buffer) {
    const fim = this.acharFim();
    const total = dados.readUInt16LE(fim + 10);
    let pos = dados.readUInt32LE(fim + 16);
    if (total === 0xffff || pos === 0xffffffff) throw new Error("ZIP64 não suportado");
    for (let i = 0; i < total; i++) {
      if (pos + 46 > dados.length || dados.readUInt32LE(pos) !== CENTRAL) throw new Error("ZIP corrompido");
      const tamanhoNome = dados.readUInt16LE(pos + 28);
      const extra = dados.readUInt16LE(pos + 30);
      const comentario = dados.readUInt16LE(pos + 32);
      const nome = dados.toString("utf8", pos + 46, pos + 46 + tamanhoNome);
      this.entradas.set(nome, {
        metodo: dados.readUInt16LE(pos + 10),
        tamanhoComprimido: dados.readUInt32LE(pos + 20),
        tamanho: dados.readUInt32LE(pos + 24),
        deslocamento: dados.readUInt32LE(pos + 42),
      });
      pos += 46 + tamanhoNome + extra + comentario;
    }
  }

  private acharFim(): number {
    const { dados } = this;
    for (let i = dados.length - 22; i >= Math.max(0, dados.length - 22 - 65535); i--) {
      if (dados.readUInt32LE(i) === EOCD) return i;
    }
    throw new Error("Arquivo ZIP inválido");
  }

  tem(nome: string): boolean {
    return this.entradas.has(nome);
  }

  nomes(): string[] {
    return [...this.entradas.keys()];
  }

  ler(nome: string): Buffer {
    const e = this.entradas.get(nome);
    if (!e) throw new Error(`Entrada ${nome} ausente no ZIP`);
    const { dados } = this;
    if (e.deslocamento + 30 > dados.length || dados.readUInt32LE(e.deslocamento) !== LOCAL) throw new Error("ZIP corrompido");
    const inicio = e.deslocamento + 30 + dados.readUInt16LE(e.deslocamento + 26) + dados.readUInt16LE(e.deslocamento + 28);
    const bruto = dados.subarray(inicio, inicio + e.tamanhoComprimido);
    if (e.tamanho > LIMITE_DESCOMPRIMIDO) throw new Error("Entrada do ZIP grande demais");
    if (e.metodo === 0) return Buffer.from(bruto);
    if (e.metodo === 8) return inflateRawSync(bruto, { maxOutputLength: Math.max(e.tamanho, 1) });
    throw new Error(`Compressão ZIP ${e.metodo} não suportada`);
  }
}
