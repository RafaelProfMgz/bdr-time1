import { UnprocessableEntityException } from "@nestjs/common";

export function invalido(tipo: string, origem: string, campo: string, input: unknown, msg: string): never {
  throw new UnprocessableEntityException({ detail: [{ type: tipo, loc: [origem, campo], msg, input }] });
}

export function inteiro(input: string, origem: "path" | "query", campo: string, maximo: bigint, minimo = 1n) {
  if (!/^[+-]?\d+(?:\.0+)?$/.test(input.trim())) {
    return invalido("int_parsing", origem, campo, input, "Input should be a valid integer, unable to parse string as an integer");
  }
  const valor = BigInt(input.trim().split(".")[0]);
  if (valor < minimo) return invalido("greater_than_equal", origem, campo, input, `Input should be greater than or equal to ${minimo}`);
  if (valor > maximo) return invalido("less_than_equal", origem, campo, input, `Input should be less than or equal to ${maximo}`);
  return valor;
}

export function obraId(id: string) {
  return Number(inteiro(id, "path", "obra_id", 2147483647n));
}

export function pagina(limite?: string, deslocamento?: string, busca?: string) {
  if (busca !== undefined && [...busca].length > 120) {
    invalido("string_too_long", "query", "busca", busca, "String should have at most 120 characters");
  }
  return { busca, limite: Number(inteiro(limite ?? "100", "query", "limite", 500n)),
    deslocamento: Number(inteiro(deslocamento ?? "0", "query", "deslocamento", 1000000n, 0n)) };
}
