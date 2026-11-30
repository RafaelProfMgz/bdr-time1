import { lerDecimal, maiorOuIgualAPotencia, quantizar, type Decimal } from "./decimal";
import { cortar, reprFloat, strip, stripChars } from "./texto";

/** Valor de célula com o tipo que o leitor do legado devolveria (int, float, Decimal, data, texto, bool, vazio). */
export type Valor =
  | null
  | boolean
  | string
  | { tipo: "int"; texto: string }
  | { tipo: "float"; valor: number }
  | { tipo: "decimal"; texto: string }
  | { tipo: "data"; iso: string };

export type Linha = readonly [numero: number, valores: readonly Valor[]];
export type CampoNumerico = "quantidade" | "coeficiente" | "custo_unitario" | "custo_total";

export const NAO_IDENTIFICADO = "não identificado";
export const LOTE = 1000;
export const LINHAS_BRUTAS_MAX = 20000;
export const TEXTO_CELULA_MAX = 2000;

/** Limites das colunas Numeric (precisão - escala): valor acima vira NULL, nunca é truncado. */
const LIMITES: Record<CampoNumerico, number> = {
  quantidade: 12, coeficiente: 10, custo_unitario: 12, custo_total: 14,
};
export const ESCALAS: Record<CampoNumerico, number> = {
  quantidade: 4, coeficiente: 6, custo_unitario: 4, custo_total: 2,
};
const CAMPOS_NUMERICOS = Object.keys(ESCALAS) as CampoNumerico[];

const CODIGO = new Set(["item", "codigo", "cod", "cod. item", "n", "no", "it"]);

const SINONIMOS: Record<string, Set<string>> = {
  descricao: new Set([
    "descricao", "descricao do servico", "discriminacao", "servico", "servicos", "material", "materiais",
    "mao de obra", "insumo", "insumos", "componentes", "equipamentos", "equipamento", "especificacao",
  ]),
  unidade: new Set(["un", "unid", "unidade", "und", "un."]),
  quantidade: new Set(["qtd", "qtde", "quantidade", "qtd total", "quant"]),
  coeficiente: new Set(["coef", "coeficiente", "consumo"]),
  custo_unitario: new Set([
    "r$/un", "custo unit insumo", "custo unitario", "valor unitario", "preco unitario", "custo unit",
    "vl unit", "r$ unit", "valor unit",
  ]),
  custo_total: new Set(["custo orcado", "orcado", "valor total", "custo total", "total", "preco total"]),
};

export interface Item {
  linha: number;
  codigo: string | null;
  descricao: string;
  descricaoNormalizada: string;
  unidade: string | null;
  quantidade: string | null;
  coeficiente: string | null;
  custoUnitario: string | null;
  custoTotal: string | null;
}

/** Minúsculas, sem acento, espaços colapsados e sem pontuação final. */
export function normalizar(texto: string): string {
  const semAcento = texto.normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
  return stripChars(semAcento.toLowerCase().replace(/[ \t\n\r\f\v\x1c-\x1f]+/g, " "), " .:");
}

function decimalDe(valor: Valor): Decimal | null {
  if (valor === null || typeof valor === "boolean") return null;
  if (typeof valor === "string") {
    const limpo = strip(valor);
    const f = floatPython(limpo);
    return f === null ? null : lerDecimal(reprFloat(f));
  }
  if (valor.tipo === "int" || valor.tipo === "decimal") return lerDecimal(valor.texto);
  if (valor.tipo === "float") return Number.isFinite(valor.valor) ? lerDecimal(reprFloat(valor.valor)) : null;
  return null;
}

const FLOAT_PYTHON = /^[+-]?(?:\d+(?:_\d+)*(?:\.(?:\d+(?:_\d+)*)?)?|\.\d+(?:_\d+)*)(?:[eE][+-]?\d+(?:_\d+)*)?$/;

/** `float(texto)` do Python para números finitos; `null` quando não converte ou não é finito. */
function floatPython(texto: string): number | null {
  if (!FLOAT_PYTHON.test(texto)) return null;
  const n = Number(texto.replaceAll("_", ""));
  return Number.isFinite(n) ? n : null;
}

/** Texto decimal com a escala da coluna só quando é número de verdade e cabe nela; senão `null`. */
export function numero(valor: Valor, campo: CampoNumerico): string | null {
  const dec = decimalDe(valor);
  if (!dec || maiorOuIgualAPotencia(dec, LIMITES[campo])) return null;
  return quantizar(dec, ESCALAS[campo]);
}

/** Texto como `str(valor)` do Python para os tipos de célula. */
function textoDe(valor: Exclude<Valor, null | boolean>): string {
  if (typeof valor === "string") return valor;
  if (valor.tipo === "float") return reprFloat(valor.valor);
  if (valor.tipo === "data") return valor.iso.replace("T", " ");
  return valor.texto;
}

/** Código do item como aparece na planilha (`1.1.1.1`); inteiro sem `.0`. */
export function codigoDoItem(valor: Valor): string | null {
  if (valor === null || typeof valor === "boolean") return null;
  let cod: string;
  if (typeof valor === "object" && valor.tipo === "float" && Number.isFinite(valor.valor) && Number.isInteger(valor.valor)) {
    cod = BigInt(valor.valor).toString();
  } else {
    cod = textoDe(valor);
  }
  cod = strip(cod);
  return cod && [...cod].length <= 40 ? cod : null;
}

export function texto(valor: Valor): string | null {
  if (typeof valor === "string" && strip(valor)) return strip(valor);
  return null;
}

/** Mapeia campo -> índice de coluna se a linha for um cabeçalho de itens, senão `null`. */
export function detectarCabecalho(linha: readonly Valor[]): Record<string, number> | null {
  const normalizadas = linha.map((c) => (typeof c === "string" ? normalizar(c) : ""));
  const desc = normalizadas.findIndex((c) => (SINONIMOS.descricao as Set<string>).has(c));
  if (desc < 0) return null;
  const mapa: Record<string, number> = { descricao: desc };
  for (const [campo, nomes] of Object.entries(SINONIMOS)) {
    if (campo === "descricao") continue;
    const idx = normalizadas.findIndex((c, i) => i > desc && nomes.has(c));
    if (idx >= 0) mapa[campo] = idx;
  }
  if (Object.keys(mapa).length < 3) return null;
  for (let i = desc - 1; i >= 0; i--) {
    if (CODIGO.has(normalizadas[i] as string)) {
      mapa.codigo = i;
      break;
    }
  }
  return mapa;
}

/** Recebe (número da linha, valores) e devolve os itens de uma aba. */
export function* extrairItens(linhas: Iterable<Linha>): Generator<Item> {
  let mapa: Record<string, number> | null = null;
  for (const [numeroLinha, valores] of linhas) {
    const cab = detectarCabecalho(valores);
    if (cab) {
      mapa = cab;
      continue;
    }
    if (mapa === null) continue;
    const atual = mapa;
    const celula = (campo: string): Valor => {
      const i = atual[campo];
      return i !== undefined && i < valores.length ? (valores[i] as Valor) : null;
    };
    const descricao = texto(celula("descricao"));
    if (!descricao || !/[A-Za-zÀ-ÿ]/.test(descricao)) continue;
    const un = texto(celula("unidade"));
    const item: Item = {
      linha: numeroLinha,
      codigo: codigoDoItem(celula("codigo")),
      descricao,
      descricaoNormalizada: normalizar(descricao),
      unidade: un && [...un].length <= 20 ? un : null,
      quantidade: numero(celula("quantidade"), "quantidade"),
      coeficiente: numero(celula("coeficiente"), "coeficiente"),
      custoUnitario: numero(celula("custo_unitario"), "custo_unitario"),
      custoTotal: numero(celula("custo_total"), "custo_total"),
    };
    if (item.unidade !== null || CAMPOS_NUMERICOS.some((c) => numeroDoItem(item, c) !== null)) yield item;
  }
}

function numeroDoItem(item: Item, campo: CampoNumerico): string | null {
  return { quantidade: item.quantidade, coeficiente: item.coeficiente, custo_unitario: item.custoUnitario, custo_total: item.custoTotal }[campo];
}

/** Célula como JSON: número, texto ou data ISO. Vazio, erro do Excel e NaN viram `null`. */
export type Bruto = null | boolean | string | { tipo: "int"; texto: string } | { tipo: "float"; valor: number };

export function valorBruto(valor: Valor): Bruto {
  if (valor === null || typeof valor === "boolean") return valor;
  if (typeof valor === "string") {
    const limpo = strip(valor);
    return !limpo || limpo.startsWith("#") ? null : cortar(limpo, TEXTO_CELULA_MAX);
  }
  if (valor.tipo === "float") return Number.isFinite(valor.valor) ? valor : null;
  if (valor.tipo === "int") return valor;
  if (valor.tipo === "decimal") {
    const n = Number(valor.texto);
    return Number.isFinite(n) ? { tipo: "float", valor: n } : null;
  }
  return valor.iso;
}

/** Valores sem as células vazias do fim; `null` se a linha toda estiver vazia. */
export function linhaBruta(valores: readonly Valor[]): Bruto[] | null {
  const vals = valores.map(valorBruto);
  while (vals.length && vals[vals.length - 1] === null) vals.pop();
  return vals.length ? vals : null;
}

/** JSON da linha bruta como o `json.dumps` do legado escreve (float inteiro com `.0`). */
export function jsonDaLinha(valores: readonly Bruto[]): string {
  return `[${valores.map(jsonDoValor).join(",")}]`;
}

function jsonDoValor(v: Bruto): string {
  if (v === null) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "string") return JSON.stringify(v);
  if (v.tipo === "int") return v.texto;
  return reprFloat(v.valor);
}
