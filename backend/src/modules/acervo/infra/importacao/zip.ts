import { crc32, inflateRawSync } from "node:zlib";

export interface EntradaZip {
  nome: string;
  metodo: number;
  comprimido: number;
  descomprimido: number;
  deslocamentoLocal: number;
}

export type FalhaZip = "ilegivel" | "excesso" | "tamanho_divergente" | "metodo";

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

function dadosComprimidos(conteudo: Buffer, entrada: EntradaZip): Buffer | undefined {
  const local = entrada.deslocamentoLocal;
  if (local + 30 > conteudo.length || conteudo.readUInt32LE(local) !== 0x04034b50) return undefined;
  const inicio = local + 30 + conteudo.readUInt16LE(local + 26) + conteudo.readUInt16LE(local + 28);
  if (inicio + entrada.comprimido > conteudo.length) return undefined;
  return conteudo.subarray(inicio, inicio + entrada.comprimido);
}

/**
 * Descompacta todas as entradas medindo o tamanho real, nunca o declarado: o orçamento é compartilhado e a
 * descompactação para no primeiro byte acima dele. Entrada cujo tamanho real difere do declarado é recusada.
 */
export function descompactar(conteudo: Buffer, entradas: EntradaZip[], orcamento: number): Map<string, Buffer> | FalhaZip {
  const arquivos = new Map<string, Buffer>();
  let restante = orcamento;
  for (const entrada of entradas) {
    if (entrada.metodo !== 0 && entrada.metodo !== 8) return "metodo";
    if (arquivos.has(entrada.nome)) return "ilegivel";
    const dados = dadosComprimidos(conteudo, entrada);
    if (!dados) return "ilegivel";
    let real = dados;
    if (entrada.metodo === 8) {
      try {
        real = inflateRawSync(dados, { maxOutputLength: restante + 1 });
      } catch (erro) {
        return (erro as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? "excesso" : "ilegivel";
      }
    }
    if (real.length > restante) return "excesso";
    if (real.length !== entrada.descomprimido) return "tamanho_divergente";
    restante -= real.length;
    arquivos.set(entrada.nome, real);
  }
  return arquivos;
}

/** Zip sem compressão (método 0) com exatamente os arquivos dados, nomes em UTF-8. */
export function empacotar(arquivos: Map<string, Buffer>): Buffer {
  const partes: Buffer[] = [];
  const centrais: Buffer[] = [];
  let deslocamento = 0;
  for (const [nome, dados] of arquivos) {
    const nomeBytes = Buffer.from(nome, "utf8");
    const crc = crc32(dados);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(dados.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dados.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(nomeBytes.length, 28);
    central.writeUInt32LE(deslocamento, 42);
    partes.push(local, nomeBytes, dados);
    centrais.push(central, nomeBytes);
    deslocamento += 30 + nomeBytes.length + dados.length;
  }
  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(arquivos.size, 8);
  fim.writeUInt16LE(arquivos.size, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(deslocamento, 16);
  return Buffer.concat([...partes, diretorio, fim]);
}
