import { UnprocessableEntityException } from "@nestjs/common";
import { erro, lerInteiro, lerTexto } from "../../../../infra/http/pydantic";
import { inteiroJson } from "../../infra/inteiro-json";

export function invalido(tipo: string, origem: string, campo: string, input: unknown, msg: string, ctx?: Record<string, unknown>): never {
  throw new UnprocessableEntityException({ detail: [erro([origem, campo], input, { type: tipo, msg, ...(ctx && { ctx }) })] });
}

type Minimo = { gt: bigint } | { ge: bigint };

export function inteiro(
  input: string, origem: "path" | "query" | "body", campo: string, maximo: bigint, minimo: Minimo = { gt: 0n },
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

const HEX = /^[0-9a-f]$/i;
const TAMANHO_MAXIMO_DO_UUID = 45;
const SIMPLES = /^[0-9a-f]{32}$/i;
const COM_HIFENS = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/i;
const INICIO_DOS_GRUPOS = [0, 9, 14, 19, 24];
const TAMANHO_DOS_GRUPOS = [8, 4, 4, 4, 12];

/** Mensagem do parser de UUID do Rust (crate `uuid`), que o Pydantic repete no 422. */
function falhaDoUuid(entrada: string, bytes: number): string {
  if (bytes > TAMANHO_MAXIMO_DO_UUID) return `invalid length: found ${bytes}`;
  const prefixado = entrada.startsWith("urn:uuid:");
  const entreChaves = !prefixado && entrada.length >= 2 && entrada.startsWith("{") && entrada.endsWith("}");
  const corpo = prefixado ? entrada.slice(9) : entreChaves ? entrada.slice(1, -1) : entrada;
  const deslocamento = prefixado ? 9 : entreChaves ? 1 : 0;
  let hifens = 0;
  let indice = 0;
  const limites = [0, 0, 0, 0];
  for (const caractere of corpo) {
    const baixo = String.fromCharCode((caractere.codePointAt(0) as number) & 0xff);
    if (baixo === "-") {
      if (hifens < 4) limites[hifens] = indice;
      hifens++;
    } else if (!HEX.test(baixo)) {
      return `invalid character: found \`${caractere}\` at ${indice + deslocamento}`;
    }
    indice += Buffer.byteLength(caractere);
  }
  if (hifens === 0 && !prefixado && !entreChaves && bytes !== 36) return `invalid length: found ${bytes}`;
  if (hifens !== 4) return `invalid group count: expected 5, found ${hifens + 1}`;
  for (let grupo = 0; grupo < 4; grupo++) {
    if (limites[grupo] !== INICIO_DOS_GRUPOS[grupo + 1] - 1) {
      return `invalid group length in group ${grupo}: expected ${TAMANHO_DOS_GRUPOS[grupo]}, found ${limites[grupo] - INICIO_DOS_GRUPOS[grupo]}`;
    }
  }
  return `invalid group length in group 4: expected 12, found ${bytes - INICIO_DOS_GRUPOS[4]}`;
}

export function uuid(input: string, campo: string) {
  const bytes = Buffer.byteLength(input);
  const hifenizado = bytes === 36 ? input : bytes === 38 && input.startsWith("{") && input.endsWith("}") ? input.slice(1, -1)
    : bytes === 45 && input.startsWith("urn:uuid:") ? input.slice(9) : undefined;
  const partes = bytes === 32 && SIMPLES.test(input) ? [input.slice(0, 8), input.slice(8, 12), input.slice(12, 16),
    input.slice(16, 20), input.slice(20)] : hifenizado === undefined ? null : COM_HIFENS.exec(hifenizado)?.slice(1);
  if (!partes) {
    const erro = falhaDoUuid(input, bytes);
    return invalido("uuid_parsing", "path", campo, input, `Input should be a valid UUID, ${erro}`, { error: erro });
  }
  return partes.join("-").toLowerCase();
}
