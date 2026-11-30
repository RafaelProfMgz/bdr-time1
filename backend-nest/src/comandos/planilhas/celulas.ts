// Conversão de células de planilha. Mesmas regras do legado (`app/importar_planilhas_gestao.py`):
// ausente ou inválido vira null, nunca um valor presumido.

export type Celula = string | number | boolean | Date | null;
export type Linha = { n: number; valores: Celula[] };
export type RefObra = [codigo: string, texto: string | null];
export type Valor = string | number | boolean | null | Valor[] | { [chave: string]: Valor };

export const MAX_COLUNAS = 200;
export const LIMITE_NUMERO_DIGITOS = 13; // |valor| < 10^13 cabe em todas as colunas numéricas

const ERROS_XLSB = new Set(["0x0", "0x7", "0xf", "0x17", "0x1d", "0x24", "0x2a"]);

export function normalizar(valor: string): string {
  const semAcento = valor.normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
  const colapsado = semAcento.toLowerCase().replace(/\s+/g, " ");
  return colapsado.replace(/^[ .:]+|[ .:]+$/g, "");
}

export function cortar(valor: string, tamanho: number): string {
  if (valor.length <= tamanho) return valor;
  return Array.from(valor).slice(0, tamanho).join("");
}

function dataIso(valor: Date): string {
  return valor.toISOString().slice(0, 10);
}

function somenteHora(valor: Date): boolean {
  return valor.getUTCFullYear() < 1900;
}

export function texto(valor: Celula | undefined, tamanho?: number): string | null {
  if (valor === null || valor === undefined || typeof valor === "boolean") return null;
  let bruto: string;
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) return null;
    bruto = Number.isInteger(valor) ? BigInt(valor).toString() : String(valor);
  } else if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    bruto = somenteHora(valor) ? valor.toISOString().slice(11, 19) : dataIso(valor);
  } else {
    bruto = valor;
  }
  const t = bruto.replace(/\u0000/g, "").replace(/\s+/g, " ").trim();
  if (!t || t.startsWith("#") || t === "-" || t === "–" || t === "—" || ERROS_XLSB.has(t)) return null;
  return tamanho ? cortar(t, tamanho) : t;
}

function cabeNasColunas(decimal: string): boolean {
  const m = /^-?(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(decimal);
  if (!m) return false;
  if (m[3] !== undefined) return Math.abs(Number(decimal)) < 10 ** LIMITE_NUMERO_DIGITOS;
  return BigInt(m[1] as string) < 10n ** BigInt(LIMITE_NUMERO_DIGITOS);
}

/** Texto decimal só quando a célula é número de verdade e cabe nas colunas; senão null. */
export function numero(valor: Celula | undefined): string | null {
  if (valor === null || valor === undefined || typeof valor === "boolean" || valor instanceof Date) return null;
  let decimal: string;
  if (typeof valor === "string") {
    const v = valor.trim();
    if (!/^-?\d+([.,]\d+)?$/.test(v)) return null;
    decimal = v.replace(",", ".");
  } else {
    if (!Number.isFinite(valor)) return null;
    decimal = String(valor);
  }
  return cabeNasColunas(decimal) ? decimal : null;
}

export function data(valor: Celula | undefined): string | null {
  if (!(valor instanceof Date) || Number.isNaN(valor.getTime()) || somenteHora(valor)) return null;
  return dataIso(valor);
}

export function codigo(valor: Celula | undefined, tamanho = 20): string | null {
  return texto(valor, tamanho);
}

/** Ano da planilha; dois dígitos (22) são do século atual (2022). */
export function ano(valor: Celula | undefined): number | null {
  const n = numero(valor);
  if (n === null || !/^-?\d+(\.0*)?$/.test(n)) return null;
  let a = Number(n.split(".")[0]);
  if (a >= 0 && a < 100) a += 2000;
  return a >= 1900 && a <= 2100 ? a : null;
}

const OBRA = /^\s*(\p{Nd}{1,6})\s*(?:[-–]\s*)?(\S.*)?$/u;

/** '728 - SPE FS USINA DE ETANOL' -> ['728', texto completo]. null se não começa por número. */
export function referenciaObra(valor: Celula | undefined): RefObra | null {
  const t = texto(valor, 255);
  if (!t) return null;
  const m = OBRA.exec(t);
  if (!m || !m[2]) return null;
  return [m[1] as string, t];
}

const STATUS_OBRA: Record<string, string> = {
  finalizada: "concluida",
  encerrada: "concluida",
  concluido: "concluida",
  concluida: "concluida",
  "em andamento": "em_andamento",
  ativa: "em_andamento",
  "em execucao": "em_andamento",
};

export function statusDaObra(valor: Celula | undefined): string | null {
  const t = texto(valor);
  if (!t) return null;
  const chave = normalizar(t);
  return Object.hasOwn(STATUS_OBRA, chave) ? (STATUS_OBRA[chave] as string) : null;
}

/** Cabeçalho normalizado para consulta: 'CUSTO ORÇ/M² CIVIL' -> 'custo_orc_m2_civil'. */
export function chave(cabecalho: string): string {
  const t = normalizar(cabecalho.replace(/²/g, "2").replace(/³/g, "3"));
  return cortar(t.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""), 120) || "coluna";
}

/** Valor da célula para JSON (linha bruta e colunas extras). */
export function json(valor: Celula | undefined): Valor {
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : somenteHora(valor) ? texto(valor, 2000) : dataIso(valor);
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  if (typeof valor === "boolean") return valor;
  if (valor === null || valor === undefined) return null;
  return texto(valor, 2000);
}
