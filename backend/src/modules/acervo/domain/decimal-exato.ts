const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/** valor = coeficiente × 10^expoente */
export type DecimalExato = { coeficiente: bigint; expoente: number };

const potencia = (n: number) => 10n ** BigInt(n);

/** Lê o texto que `lerDecimal` já aprovou (sinal, dígitos, ponto, expoente). */
export function lerDecimalExato(texto: string): DecimalExato {
  const partes = DECIMAL.exec(texto);
  const [, sinal = "", inteira = "", fracao = "", expoente = "0"] = partes ?? [];
  if (!partes || !`${inteira}${fracao}`) throw new Error(`Decimal inválido: ${texto}`);
  const magnitude = BigInt(`${inteira}${fracao}`);
  return {
    coeficiente: sinal === "-" ? -magnitude : magnitude,
    expoente: Number(expoente) - fracao.length,
  };
}

export const multiplicar = (a: DecimalExato, b: DecimalExato): DecimalExato =>
  ({ coeficiente: a.coeficiente * b.coeficiente, expoente: a.expoente + b.expoente });

export function somar(a: DecimalExato, b: DecimalExato): DecimalExato {
  const expoente = Math.min(a.expoente, b.expoente);
  return {
    coeficiente: a.coeficiente * potencia(a.expoente - expoente) + b.coeficiente * potencia(b.expoente - expoente),
    expoente,
  };
}

const digitos = (n: bigint) => (n < 0n ? -n : n).toString().length;

/** Arredonda para `significativos` dígitos (ROUND_HALF_EVEN), como o contexto padrão de 28 dígitos do Python. */
export function arredondarSignificativos(valor: DecimalExato, significativos: number): DecimalExato {
  const excesso = digitos(valor.coeficiente) - significativos;
  if (excesso <= 0) return valor;
  const reduzido = reduzir(valor.coeficiente, excesso);
  return { coeficiente: reduzido, expoente: valor.expoente + excesso };
}

function reduzir(coeficiente: bigint, casas: number) {
  const negativo = coeficiente < 0n;
  const absoluto = negativo ? -coeficiente : coeficiente;
  const divisor = potencia(casas);
  let quociente = absoluto / divisor;
  const resto = absoluto % divisor;
  const dobro = resto * 2n;
  if (dobro > divisor || (dobro === divisor && quociente % 2n === 1n)) quociente += 1n;
  return negativo ? -quociente : quociente;
}

/** Inteiro escalado por 10^casas, arredondado em ROUND_HALF_EVEN, como `Decimal.quantize`. */
export function quantizar(valor: DecimalExato, casas: number): bigint {
  const deslocamento = valor.expoente + casas;
  return deslocamento >= 0
    ? valor.coeficiente * potencia(deslocamento)
    : reduzir(valor.coeficiente, -deslocamento);
}

/** Texto com exatamente `casas` casas, como o PostgreSQL devolve um `numeric(_, casas)`. */
export function escaladoParaTexto(escalado: bigint, casas: number) {
  const negativo = escalado < 0n;
  const bruto = (negativo ? -escalado : escalado).toString().padStart(casas + 1, "0");
  const corpo = casas === 0 ? bruto : `${bruto.slice(0, -casas)}.${bruto.slice(-casas)}`;
  return negativo ? `-${corpo}` : corpo;
}

export const fixo = (entrada: string, casas: number) => escaladoParaTexto(quantizar(lerDecimalExato(entrada), casas), casas);
