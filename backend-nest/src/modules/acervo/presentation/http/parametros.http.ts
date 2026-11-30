import { UnprocessableEntityException } from "@nestjs/common";
import { erro, lerInteiro, lerTexto } from "../../../../infra/http/pydantic";
import { inteiroJson } from "../../infra/inteiro-json";

export function invalido(tipo: string, origem: string, campo: string, input: unknown, msg: string, ctx?: Record<string, unknown>): never {
  throw new UnprocessableEntityException({ detail: [erro([origem, campo], input, { type: tipo, msg, ...(ctx && { ctx }) })] });
}

type Minimo = { gt: bigint } | { ge: bigint };

export function inteiro(
  input: string, origem: "path" | "query", campo: string, maximo: bigint, minimo: Minimo = { gt: 0n },
) {
  const lido = lerInteiro(input);
  if (!lido.ok) return invalido(lido.type, origem, campo, input, lido.msg);
  const valor = BigInt(input.trim().replaceAll("_", "").replace(/\.0+$/, ""));
  if ("gt" in minimo ? valor <= minimo.gt : valor < minimo.ge) {
    return "gt" in minimo
      ? invalido("greater_than", origem, campo, input, `Input should be greater than ${minimo.gt}`, { gt: Number(minimo.gt) })
      : invalido("greater_than_equal", origem, campo, input, `Input should be greater than or equal to ${minimo.ge}`, { ge: Number(minimo.ge) });
  }
  if (valor > maximo) {
    return invalido("less_than_equal", origem, campo, input, `Input should be less than or equal to ${maximo}`, { le: inteiroJson(maximo.toString()) });
  }
  return valor;
}

export function obraId(id: string) {
  return Number(inteiro(id, "path", "obra_id", 2147483647n));
}

export function texto(valor: string | undefined, campo: string, maxLength: number) {
  if (valor === undefined) return undefined;
  const lido = lerTexto(valor, { maxLength });
  return lido.ok ? valor : invalido(lido.type, "query", campo, valor, lido.msg, lido.ctx);
}

/** Valida todos os campos e devolve os 422 juntos, como o FastAPI faz, na ordem em que foram declarados. */
export function coletar<T extends Record<string, () => unknown>>(campos: T): { [K in keyof T]: ReturnType<T[K]> } {
  const detalhes: unknown[] = [];
  const valores: Record<string, unknown> = {};
  for (const [nome, ler] of Object.entries(campos)) {
    try {
      valores[nome] = ler();
    } catch (erro) {
      if (!(erro instanceof UnprocessableEntityException)) throw erro;
      detalhes.push(...(erro.getResponse() as { detail: unknown[] }).detail);
    }
  }
  if (detalhes.length) throw new UnprocessableEntityException({ detail: detalhes });
  return valores as { [K in keyof T]: ReturnType<T[K]> };
}

export function pagina(limite?: string, deslocamento?: string, busca?: string, filtro?: { categoria?: string }) {
  return coletar({
    busca: () => texto(busca, "busca", 120),
    ...(filtro && { categoria: () => texto(filtro.categoria, "categoria", 40) }),
    limite: () => Number(inteiro(limite ?? "100", "query", "limite", 500n, { ge: 1n })),
    deslocamento: () => Number(inteiro(deslocamento ?? "0", "query", "deslocamento", 1000000n, { ge: 0n })),
  });
}

export function escalar(valor: unknown): string | undefined {
  return Array.isArray(valor) ? (valor.at(-1) as string | undefined) : (valor as string | undefined);
}

export function uuid(input: string, campo: string) {
  const partes = /^(?:urn:uuid:)?\{?([a-f0-9]{8})-?([a-f0-9]{4})-?([a-f0-9]{4})-?([a-f0-9]{4})-?([a-f0-9]{12})\}?$/i.exec(input);
  if (!partes) return invalido("uuid_parsing", "path", campo, input, "Input should be a valid UUID");
  return partes.slice(1).join("-").toLowerCase();
}
