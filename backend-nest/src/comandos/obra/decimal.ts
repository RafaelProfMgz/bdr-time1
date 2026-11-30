/** Decimal exato (inteiro grande e expoente), com o arredondamento `ROUND_HALF_EVEN` do `round(Decimal, n)` do Python. */

export interface Decimal {
  negativo: boolean;
  coef: bigint;
  exp: number;
}

const FORMATO = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

export function lerDecimal(texto: string): Decimal | null {
  const m = FORMATO.exec(texto);
  if (!m) return null;
  const [, sinal = "", inteiro = "", fracao = "", expoente = "0"] = m;
  if (!inteiro && !fracao) return null;
  const exp = Number(expoente) - fracao.length;
  if (!Number.isSafeInteger(exp)) return null;
  return { negativo: sinal === "-", coef: BigInt(`${inteiro}${fracao}` || "0"), exp };
}

/** `abs(valor) >= 10**potencia`. */
export function maiorOuIgualAPotencia(valor: Decimal, potencia: number): boolean {
  if (valor.coef === 0n) return false;
  return valor.coef.toString().length - 1 + valor.exp >= potencia;
}

/** `str(round(valor, escala))`: texto com exatamente `escala` casas. */
export function quantizar(valor: Decimal, escala: number): string {
  let inteiro: bigint;
  if (valor.exp + escala >= 0) {
    inteiro = valor.coef * 10n ** BigInt(valor.exp + escala);
  } else {
    const divisor = 10n ** BigInt(-valor.exp - escala);
    inteiro = valor.coef / divisor;
    const resto = valor.coef % divisor;
    const dobro = resto * 2n;
    if (dobro > divisor || (dobro === divisor && inteiro % 2n === 1n)) inteiro += 1n;
  }
  const texto = inteiro.toString().padStart(escala + 1, "0");
  const corpo = escala ? `${texto.slice(0, -escala)}.${texto.slice(-escala)}` : texto;
  return valor.negativo && inteiro !== 0n ? `-${corpo}` : corpo;
}

/** `format(valor.normalize(), "f")`. */
export function normalizarTexto(valor: Decimal): string {
  let { coef, exp } = valor;
  if (coef === 0n) return "0";
  while (coef % 10n === 0n) {
    coef /= 10n;
    exp += 1;
  }
  const digitos = coef.toString();
  const sinal = valor.negativo ? "-" : "";
  if (exp >= 0) return `${sinal}${digitos}${"0".repeat(exp)}`;
  if (digitos.length > -exp) return `${sinal}${digitos.slice(0, exp)}.${digitos.slice(exp)}`;
  return `${sinal}0.${"0".repeat(-exp - digitos.length)}${digitos}`;
}
