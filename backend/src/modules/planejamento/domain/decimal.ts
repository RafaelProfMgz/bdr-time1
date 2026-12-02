/**
 * Conta exata para as ferramentas de cálculo: cada valor é uma fração de inteiros grandes e só é arredondado na
 * saída, em ROUND_HALF_EVEN (como o `Decimal.quantize` do legado). Nunca passa por `number` de ponto flutuante.
 */
export interface Racional {
  n: bigint;
  /** Sempre positivo. */
  d: bigint;
}

const DECIMAL = /^([+-]?)(\d+)(?:\.(\d+))?$/;
const potencia = (casas: number) => 10n ** BigInt(casas);
const abs = (x: bigint) => (x < 0n ? -x : x);

function mdc(a: bigint, b: bigint): bigint {
  let [x, y] = [abs(a), abs(b)];
  while (y) [x, y] = [y, x % y];
  return x || 1n;
}

function reduzir(n: bigint, d: bigint): Racional {
  if (d === 0n) throw new RangeError("divisão por zero");
  const sinal = d < 0n ? -1n : 1n;
  const g = mdc(n, d);
  return { n: (sinal * n) / g, d: (sinal * d) / g };
}

export const inteiro = (valor: bigint | number): Racional => ({ n: BigInt(valor), d: 1n });
export const ZERO = inteiro(0);
export const UM = inteiro(1);

/** Decimal em texto simples (`-12.50`), sem expoente. Devolve `null` se o texto não for desse formato. */
export function lerRacional(texto: string): Racional | null {
  const partes = DECIMAL.exec(texto);
  if (!partes) return null;
  const [, sinal, inteira, fracao = ""] = partes;
  const n = BigInt(`${inteira}${fracao}`);
  return reduzir(sinal === "-" ? -n : n, potencia(fracao.length));
}

export const somar = (a: Racional, b: Racional) => reduzir(a.n * b.d + b.n * a.d, a.d * b.d);
export const subtrair = (a: Racional, b: Racional) => reduzir(a.n * b.d - b.n * a.d, a.d * b.d);
export const multiplicar = (a: Racional, b: Racional) => reduzir(a.n * b.n, a.d * b.d);
export const dividir = (a: Racional, b: Racional) => reduzir(a.n * b.d, a.d * b.n);
export const comparar = (a: Racional, b: Racional) => {
  const diferenca = a.n * b.d - b.n * a.d;
  return diferenca === 0n ? 0 : diferenca < 0n ? -1 : 1;
};

/** Inteiro escalado por 10^casas, em ROUND_HALF_EVEN, e se o arredondamento perdeu algo. */
function escalar(valor: Racional, casas: number) {
  const numerador = abs(valor.n) * potencia(casas);
  let quociente = numerador / valor.d;
  const resto = numerador % valor.d;
  const dobro = resto * 2n;
  if (dobro > valor.d || (dobro === valor.d && quociente % 2n === 1n)) quociente += 1n;
  return { escalado: valor.n < 0n ? -quociente : quociente, exato: resto === 0n };
}

/** Texto com exatamente `casas` casas decimais. */
export function fixo(valor: Racional, casas: number) {
  const { escalado, exato } = escalar(valor, casas);
  const bruto = abs(escalado).toString().padStart(casas + 1, "0");
  const corpo = casas ? `${bruto.slice(0, -casas)}.${bruto.slice(-casas)}` : bruto;
  return { texto: escalado < 0n ? `-${corpo}` : corpo, exato };
}

/** Texto com até `casas` casas, sem zeros à direita. */
export function enxuto(valor: Racional, casas: number) {
  const { texto, exato } = fixo(valor, casas);
  return { texto: texto.includes(".") ? texto.replace(/\.?0+$/, "") : texto, exato };
}
