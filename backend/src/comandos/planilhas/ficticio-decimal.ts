// Aritmética decimal exata (BigInt em escala fixa) para os totais do seed, sem erro de ponto flutuante.

/** Valores em escala de 4 casas decimais: 1,5 -> 15000n. */
export type Dec4 = bigint;

const DEZ4 = 10_000n;

/** `Decimal(str(round(valor, casas)))` do legado: arredonda o float e guarda o decimal exato. */
export function dinheiro(valor: number, casas = 2): string {
  return valor.toFixed(casas);
}

export function paraDec4(decimal: string): Dec4 {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(decimal);
  if (!m) throw new Error(`Decimal inválido: ${decimal}`);
  const frac = (m[3] ?? "").padEnd(4, "0");
  if (frac.length > 4) throw new Error(`Mais de 4 casas decimais: ${decimal}`);
  const valor = BigInt(m[2] as string) * DEZ4 + BigInt(frac);
  return m[1] ? -valor : valor;
}

export function textoDec4(valor: Dec4): string {
  const negativo = valor < 0n;
  const abs = negativo ? -valor : valor;
  return `${negativo ? "-" : ""}${abs / DEZ4}.${(abs % DEZ4).toString().padStart(4, "0")}`;
}

/** Divide `n` por 10^casas e arredonda para o inteiro mais próximo, empate para o par (ROUND_HALF_EVEN). */
function dividirPar(n: bigint, casas: number): bigint {
  const base = 10n ** BigInt(casas);
  const sinal = n < 0n ? -1n : 1n;
  const abs = n < 0n ? -n : n;
  let q = abs / base;
  const resto = abs % base;
  const dobro = resto * 2n;
  if (dobro > base || (dobro === base && q % 2n === 1n)) q += 1n;
  return sinal * q;
}

/** `round(a * b, 2)` com a e b em 4 casas: texto com 2 casas. */
export function produtoArredondado(a: Dec4, b: Dec4): string {
  return textoCentavos(dividirPar(a * b, 6));
}

/** Soma de produtos a*b (escala 8), preservando todas as casas. */
export type Escala8 = bigint;
export function produto8(a: Dec4, b: Dec4): Escala8 {
  return a * b;
}

/** `round(total * (1 + bdi / 100), 2)`: total em escala 8 e bdi com 2 casas ("23.45"). */
export function totalComBdi(total: Escala8, bdi: string): string {
  const [inteiro = "0", frac = ""] = bdi.split(".");
  const bdi2 = BigInt(inteiro) * 100n + BigInt(frac.padEnd(2, "0").slice(0, 2)); // 23.45 -> 2345
  const fator4 = 10_000n + bdi2; // 1 + 0,2345 em 4 casas
  return textoCentavos(dividirPar(total * fator4, 10));
}

function textoCentavos(centavos: bigint): string {
  const negativo = centavos < 0n;
  const abs = negativo ? -centavos : centavos;
  return `${negativo ? "-" : ""}${abs / 100n}.${(abs % 100n).toString().padStart(2, "0")}`;
}
