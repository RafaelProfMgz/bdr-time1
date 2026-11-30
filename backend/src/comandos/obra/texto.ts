/** Operações de texto com a mesma semântica do Python usado pelo legado (espaço, fatias por ponto de código, repr de float). */

const ESPACO = "\\t\\n\\v\\f\\r \\x1c-\\x1f\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
export const ESPACO_CLASSE = `[${ESPACO}]`;
const INICIO = new RegExp(`^${ESPACO_CLASSE}+`);
const FIM = new RegExp(`${ESPACO_CLASSE}+$`);

/** `str.strip()` do Python: remove todo espaço Unicode, inclusive \x1c-\x1f e \x85. */
export function strip(texto: string): string {
  return texto.replace(INICIO, "").replace(FIM, "");
}

/** `str.strip(chars)`. */
export function stripChars(texto: string, chars: string): string {
  let inicio = 0;
  let fim = texto.length;
  while (inicio < fim && chars.includes(texto[inicio] as string)) inicio++;
  while (fim > inicio && chars.includes(texto[fim - 1] as string)) fim--;
  return texto.slice(inicio, fim);
}

/** Tamanho em pontos de código, como `len()` do Python. */
export function tamanho(texto: string): number {
  let n = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < texto.length) {
      const d = texto.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) i++;
    }
    n++;
  }
  return n;
}

/** `texto[:limite]` por pontos de código, sem partir um par substituto. */
export function cortar(texto: string, limite: number): string {
  if (texto.length <= limite) return texto;
  let n = 0;
  let i = 0;
  while (i < texto.length && n < limite) {
    const c = texto.charCodeAt(i);
    i += c >= 0xd800 && c <= 0xdbff && i + 1 < texto.length ? 2 : 1;
    n++;
  }
  return texto.slice(0, i);
}

/** `repr(float)` do Python: dígitos mais curtos que reproduzem o valor, expoente a partir de 1e16 e abaixo de 1e-4. */
export function reprFloat(n: number): string {
  if (Number.isNaN(n)) return "nan";
  if (!Number.isFinite(n)) return n < 0 ? "-inf" : "inf";
  if (n === 0) return Object.is(n, -0) ? "-0.0" : "0.0";
  const [mantissa = "", expoente = "0"] = Math.abs(n).toExponential().split("e");
  const digitos = mantissa.replace(".", "");
  const exp = Number(expoente);
  const sinal = n < 0 ? "-" : "";
  if (exp < -4 || exp >= 16) {
    const resto = digitos.slice(1);
    return `${sinal}${digitos[0]}${resto ? `.${resto}` : ""}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  if (exp >= 0) {
    if (digitos.length <= exp + 1) return `${sinal}${digitos.padEnd(exp + 1, "0")}.0`;
    return `${sinal}${digitos.slice(0, exp + 1)}.${digitos.slice(exp + 1)}`;
  }
  return `${sinal}0.${"0".repeat(-exp - 1)}${digitos}`;
}

/** `str.splitlines()` do Python. */
export function linhasDoTexto(texto: string): string[] {
  const linhas = texto.split(/\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/);
  if (linhas.length && linhas[linhas.length - 1] === "") linhas.pop();
  return linhas;
}

/** Ordem de `sorted()` sobre strings: por ponto de código. */
export function compararPython(a: string, b: string): number {
  const x = Array.from(a, (c) => c.codePointAt(0) as number);
  const y = Array.from(b, (c) => c.codePointAt(0) as number);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return (x[i] as number) - (y[i] as number);
  return x.length - y.length;
}

/** `Path.suffix` do Python 3.12. */
export function sufixo(nome: string): string {
  const i = nome.lastIndexOf(".");
  return i <= 0 || i === nome.length - 1 ? "" : nome.slice(i);
}

/** Corta o texto se houver parte substituta solta na ponta, para o PostgreSQL aceitar a codificação UTF-8. */
export function semSubstitutoSolto(texto: string): string {
  return texto.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "");
}
