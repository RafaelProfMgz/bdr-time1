const rawJSON = (JSON as unknown as { rawJSON(texto: string): { rawJSON: string } }).rawJSON;

type Reviver = (chave: string, valor: unknown, contexto?: { source?: string }) => unknown;

export function flutuantePython(numero: number): string {
  if (Object.is(numero, -0)) return "-0.0";
  const modulo = Math.abs(numero);
  if (modulo >= 1e16 || (modulo !== 0 && modulo < 1e-4)) {
    return numero.toExponential().replace(/e([+-])(\d)$/, (_, sinal: string, digito: string) => `e${sinal}0${digito}`);
  }
  return Number.isInteger(numero) ? `${numero}.0` : String(numero);
}

export function flutuanteJson(numero: number): string {
  if (Object.is(numero, -0)) return "-0.0";
  if (numero === 0) return "0.0";
  const [mantissa, expoente] = numero.toExponential().split("e");
  const potencia = Number(expoente);
  if (potencia < -5 || potencia > 15) return `${mantissa}e${potencia}`;
  return Number.isInteger(numero) ? `${numero}.0` : String(numero);
}

export function lerValores(texto: string): unknown[] {
  const reviver: Reviver = (_chave, valor, contexto) => {
    if (typeof valor !== "number" || contexto?.source === undefined) return valor;
    const origem = contexto.source;
    return rawJSON(/[.eE]/.test(origem) ? flutuanteJson(Number(origem)) : BigInt(origem).toString());
  };
  const valores: unknown = JSON.parse(texto, reviver as Parameters<typeof JSON.parse>[1]);
  return Array.isArray(valores) ? valores : [];
}

const bruto = (valor: unknown) => (typeof valor === "object" && valor !== null && "rawJSON" in valor ? String(valor.rawJSON) : undefined);

export function textoPython(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === "" || valor === false) return null;
  const numero = bruto(valor);
  if (numero !== undefined) return Number(numero) === 0 ? null : /[.eE]/.test(numero) ? flutuantePython(Number(numero)) : numero;
  if (valor === true) return "True";
  return typeof valor === "string" ? valor.trim() : JSON.stringify(valor);
}

export function celulasDaLinha(linha: unknown[], cabecalho: unknown[]) {
  return linha.flatMap((valor, indice) => valor === null || valor === "" ? [] : [{
    coluna: indice + 1,
    cabecalho: textoPython(cabecalho[indice]),
    valor,
  }]);
}
