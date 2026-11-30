export const LIMITE_PRECO = 13;

const PLANO = /^([+-]?)(\d+)(?:\.(\d+))?$/;

export function lerDecimal(entrada: unknown): string | undefined {
  if (typeof entrada === "number") {
    if (!Number.isFinite(entrada)) return undefined;
    if (entrada === 0) return "0";
    return entrada.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 });
  }
  if (typeof entrada !== "string") return undefined;
  const texto = entrada.trim();
  const partes = PLANO.exec(texto);
  if (!partes) return undefined;
  return `${partes[1] === "-" ? "-" : ""}${partes[2]}${partes[3] === undefined ? "" : `.${partes[3]}`}`;
}

function canonico(texto: string) {
  const partes = PLANO.exec(texto);
  if (!partes) throw new Error(`Decimal inválido: ${texto}`);
  const inteiro = partes[2].replace(/^0+(?=\d)/, "");
  const fracao = (partes[3] ?? "").replace(/0+$/, "");
  const zero = inteiro === "0" && fracao === "";
  return `${partes[1] === "-" && !zero ? "-" : ""}${inteiro}.${fracao}`;
}

export function decimaisIguais(a: string, b: string) {
  return canonico(a) === canonico(b);
}

export function decimalNegativo(texto: string) {
  return canonico(texto).startsWith("-");
}

export function decimalAcimaDoLimite(texto: string) {
  return canonico(texto).replace("-", "").split(".")[0].length > LIMITE_PRECO;
}
