export const FORMATOS = ["csv", "xlsx", "xlsm"] as const;
export type Formato = (typeof FORMATOS)[number];
export const SEPARADORES = [",", ";"] as const;
export type Separador = (typeof SEPARADORES)[number];

export const TAMANHO_MAXIMO = 10 * 1024 * 1024;
export const LINHAS_MAXIMAS = 5000;
export const COLUNAS_MAXIMAS = 200;
/** Para de ler a aba depois de tantas linhas vazias seguidas, como o serviço de processamento. */
export const LINHAS_VAZIAS_MAX = 1000;
export const DESCOMPACTADO_MAXIMO = 100 * 1024 * 1024;
export const ENTRADAS_ZIP_MAXIMAS = 10000;
export const ABA_MAX = 31;
export const LINHA_CABECALHO_MAXIMA = 1048576;

export const MENSAGEM_ARQUIVO_GRANDE = "Arquivo maior que 10 MiB. Divida a planilha em arquivos menores.";

/** Arquivo que não pode ser lido: a mensagem vai para o usuário como está. */
export class ArquivoRecusado extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArquivoRecusado";
  }
}

/** Valor de uma célula como veio do arquivo. Célula vazia é `null`. */
export type CelulaLida =
  | { tipo: "texto"; texto: string }
  | { tipo: "numero"; texto: string; numero: number }
  | { tipo: "booleano"; texto: string; valor: boolean }
  | { tipo: "data"; texto: string }
  | { tipo: "formula_sem_valor"; texto: string }
  | { tipo: "erro"; texto: string };

export interface OpcoesLeitura {
  aba?: string;
  /** Número da linha do cabeçalho na planilha (a partir de 1). Ausente: a primeira linha não vazia. */
  linha_cabecalho?: number;
  separador?: Separador;
}

export interface LinhaLida {
  /** Número da linha na planilha (registro do CSV), a partir de 1. */
  numero: number;
  celulas: (CelulaLida | null)[];
}

export interface Tabela {
  formato: Formato;
  abas: string[];
  aba: string | null;
  separador: Separador | null;
  linha_cabecalho: number;
  cabecalhos: (string | null)[];
  linhas: LinhaLida[];
  /** Avisos do arquivo inteiro (macros ignoradas, vínculos externos). */
  alertas: string[];
}

export function formatoDoNome(nome: string): Formato {
  const extensao = /\.([^./\\]+)$/.exec(nome.trim())?.[1]?.toLowerCase() ?? "";
  if ((FORMATOS as readonly string[]).includes(extensao)) return extensao as Formato;
  const recebido = extensao ? `.${extensao}` : "sem extensão";
  throw new ArquivoRecusado(`Formato ${recebido} não aceito. Envie .csv, .xlsx ou .xlsm (o .xls antigo não é lido: salve como .xlsx).`);
}

export const vazia = (celula: CelulaLida | null | undefined) => !celula || celula.texto.trim() === "";

/**
 * Escolhe o cabeçalho e as linhas de dados, nas regras comuns aos formatos: cabeçalho na linha pedida ou na primeira não
 * vazia, linhas vazias puladas, leitura interrompida após `LINHAS_VAZIAS_MAX` vazias seguidas, limites de linhas e colunas.
 */
export function recortar(
  linhas: Iterable<LinhaLida>, opcoes: OpcoesLeitura, onde: string,
): Pick<Tabela, "linha_cabecalho" | "cabecalhos" | "linhas"> {
  let cabecalho: LinhaLida | undefined;
  const dados: LinhaLida[] = [];
  let vazias = 0;
  let anterior = 0;
  for (const linha of linhas) {
    if (!cabecalho) {
      if (opcoes.linha_cabecalho !== undefined && linha.numero < opcoes.linha_cabecalho) continue;
      if (opcoes.linha_cabecalho !== undefined && linha.numero > opcoes.linha_cabecalho) break;
      if (linha.celulas.every(vazia)) continue;
      cabecalho = linha;
      anterior = linha.numero;
      continue;
    }
    vazias += linha.numero - anterior - 1;
    anterior = linha.numero;
    if (vazias >= LINHAS_VAZIAS_MAX) break;
    if (linha.celulas.every(vazia)) {
      vazias += 1;
      if (vazias >= LINHAS_VAZIAS_MAX) break;
      continue;
    }
    vazias = 0;
    if (dados.length >= LINHAS_MAXIMAS) {
      throw new ArquivoRecusado(`${onde} tem mais de ${LINHAS_MAXIMAS.toLocaleString("pt-BR")} linhas de dados. Divida a planilha em arquivos menores.`);
    }
    dados.push(linha);
  }
  if (!cabecalho) {
    throw new ArquivoRecusado(opcoes.linha_cabecalho === undefined
      ? `${onde} não tem nenhuma linha preenchida.`
      : `A linha ${opcoes.linha_cabecalho} está vazia: escolha a linha do cabeçalho.`);
  }
  const ultimaColuna = (linha: LinhaLida) => {
    for (let i = linha.celulas.length - 1; i >= 0; i--) if (!vazia(linha.celulas[i])) return i + 1;
    return 0;
  };
  const colunas = Math.max(ultimaColuna(cabecalho), ...dados.map(ultimaColuna));
  if (colunas > COLUNAS_MAXIMAS) {
    throw new ArquivoRecusado(`${onde} tem mais de ${COLUNAS_MAXIMAS} colunas com dados. Remova as colunas que não fazem parte do cadastro.`);
  }
  const ajustar = (celulas: (CelulaLida | null)[]) => Array.from({ length: colunas }, (_, i) => vazia(celulas[i]) ? null : celulas[i]);
  return {
    linha_cabecalho: cabecalho.numero,
    cabecalhos: ajustar(cabecalho.celulas).map((celula) => celula ? celula.texto.trim() : null),
    linhas: dados.map(({ numero, celulas }) => ({ numero, celulas: ajustar(celulas) })),
  };
}
