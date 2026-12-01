import { inflateRawSync } from "node:zlib";

export interface EntradaZip {
  nome: string;
  metodo: number;
  comprimido: number;
  descomprimido: number;
  deslocamentoLocal: number;
}

/** Entradas do diretório central do zip, sem descompactar nada. Zip64 e zip corrompido são `ilegivel`. */
export function entradasDoZip(conteudo: Buffer, maximo: number): EntradaZip[] | "ilegivel" | "excesso" {
  const minimo = Math.max(0, conteudo.length - 22 - 0xffff);
  let fim = -1;
  for (let i = conteudo.length - 22; i >= minimo; i--) {
    if (conteudo.readUInt32LE(i) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) return "ilegivel";
  const total = conteudo.readUInt16LE(fim + 10);
  let posicao = conteudo.readUInt32LE(fim + 16);
  if (total === 0xffff || posicao === 0xffffffff) return "ilegivel";
  if (total > maximo) return "excesso";
  const entradas: EntradaZip[] = [];
  for (let n = 0; n < total; n++) {
    if (posicao + 46 > conteudo.length || conteudo.readUInt32LE(posicao) !== 0x02014b50) return "ilegivel";
    const tamanhoNome = conteudo.readUInt16LE(posicao + 28);
    const extra = conteudo.readUInt16LE(posicao + 30);
    const comentario = conteudo.readUInt16LE(posicao + 32);
    entradas.push({
      nome: conteudo.toString("utf8", posicao + 46, posicao + 46 + tamanhoNome),
      metodo: conteudo.readUInt16LE(posicao + 10),
      comprimido: conteudo.readUInt32LE(posicao + 20),
      descomprimido: conteudo.readUInt32LE(posicao + 24),
      deslocamentoLocal: conteudo.readUInt32LE(posicao + 42),
    });
    posicao += 46 + tamanhoNome + extra + comentario;
  }
  return entradas;
}

/** Conteúdo de uma entrada pequena (até `limite` bytes descompactados). `undefined` se não der para ler. */
export function lerEntrada(conteudo: Buffer, entrada: EntradaZip, limite: number): Buffer | undefined {
  const local = entrada.deslocamentoLocal;
  if (local + 30 > conteudo.length || conteudo.readUInt32LE(local) !== 0x04034b50) return undefined;
  const inicio = local + 30 + conteudo.readUInt16LE(local + 26) + conteudo.readUInt16LE(local + 28);
  const dados = conteudo.subarray(inicio, inicio + entrada.comprimido);
  try {
    if (entrada.metodo === 0) return dados.length <= limite ? dados : undefined;
    if (entrada.metodo === 8) return inflateRawSync(dados, { maxOutputLength: limite });
  } catch {
    return undefined;
  }
  return undefined;
}
