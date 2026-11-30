import {
  UnprocessableEntityException, type ArgumentMetadata, type PipeTransform,
} from "@nestjs/common";
import { registerDecorator, type ValidationOptions } from "class-validator";

export type Falha = { type: string; msg: string; ctx?: Record<string, unknown> };
export type Resultado<T> = { ok: true; value: T } | ({ ok: false } & Falha);

export type Limites = { gt?: number; ge?: number; lt?: number; le?: number };
export type RegrasDecimal = Limites & { maxDigits?: number; decimalPlaces?: number };
export type RegrasTexto = { minLength?: number; maxLength?: number; pattern?: RegExp };
export type RegrasValor = { pattern?: RegExp; valido: (value: string) => boolean; mensagem: string };

const ok = <T>(value: T): Resultado<T> => ({ ok: true, value });
const falha = (type: string, msg: string, ctx?: Record<string, unknown>): Resultado<never> =>
  ({ ok: false, type, msg, ...(ctx ? { ctx } : {}) });

const plural = (n: number, singular: string, plural_: string) => (n === 1 ? singular : plural_);

function pythonRepr(value: unknown) {
  if (typeof value !== "string") return String(value);
  return value.includes("'") && !value.includes("\"") ? `"${value}"` : `'${value.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
}

export function esperados(values: readonly unknown[]) {
  const items = values.map(pythonRepr);
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

const NUMERO_LIMITES: [keyof Limites, string, (value: number, limit: number) => boolean][] = [
  ["le", "less than or equal to", (v, l) => v <= l],
  ["lt", "less than", (v, l) => v < l],
  ["ge", "greater than or equal to", (v, l) => v >= l],
  ["gt", "greater than", (v, l) => v > l],
];

const TIPO_DO_LIMITE = {
  le: "less_than_equal", lt: "less_than", ge: "greater_than_equal", gt: "greater_than",
} as const;

function limites(value: number, rules: Limites): Resultado<number> {
  for (const [key, text, test] of NUMERO_LIMITES) {
    const limit = rules[key];
    if (limit !== undefined && !test(value, limit)) {
      return falha(TIPO_DO_LIMITE[key], `Input should be ${text} ${limit}`, { [key]: limit });
    }
  }
  return ok(value);
}

const INTEIRO = /^[+-]?\d+(?:_\d+)*(?:\.0+)?$/;
const FLOAT = /^[+-]?(?:\d+(?:_\d+)*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const FLOAT_ESPECIAL = /^[+-]?(?:inf|infinity|nan)$/i;
const DECIMAL = /^([+-]?)(\d+(?:_\d+)*)?(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;
const VERDADEIRO = new Set(["1", "on", "t", "true", "y", "yes"]);
const FALSO = new Set(["0", "off", "f", "false", "n", "no"]);

export function lerInteiro(input: unknown, rules: Limites = {}): Resultado<number> {
  let value: number;
  if (typeof input === "boolean") value = Number(input);
  else if (typeof input === "number") {
    if (!Number.isFinite(input)) return falha("finite_number", "Input should be a finite number");
    if (!Number.isInteger(input)) {
      return falha("int_from_float", "Input should be a valid integer, got a number with a fractional part");
    }
    value = input;
  } else if (typeof input === "string") {
    const text = input.trim();
    if (!INTEIRO.test(text)) {
      return falha("int_parsing", "Input should be a valid integer, unable to parse string as an integer");
    }
    value = Number(text.replaceAll("_", "").split(".")[0]);
  } else return falha("int_type", "Input should be a valid integer");
  return limites(value, rules);
}

export function lerNumero(input: unknown, rules: Limites = {}): Resultado<number> {
  let value: number;
  if (typeof input === "boolean") value = Number(input);
  else if (typeof input === "number") value = input;
  else if (typeof input === "string") {
    const text = input.trim();
    if (FLOAT.test(text)) value = Number(text.replaceAll("_", ""));
    else if (FLOAT_ESPECIAL.test(text)) value = /nan/i.test(text) ? Number.NaN : text.startsWith("-") ? -Infinity : Infinity;
    else return falha("float_parsing", "Input should be a valid number, unable to parse string as a number");
  } else return falha("float_type", "Input should be a valid number");
  return limites(value, rules);
}

export function lerBooleano(input: unknown): Resultado<boolean> {
  if (typeof input === "boolean") return ok(input);
  if (typeof input === "string") {
    if (VERDADEIRO.has(input.toLowerCase())) return ok(true);
    if (FALSO.has(input.toLowerCase())) return ok(false);
    return falha("bool_parsing", "Input should be a valid boolean, unable to interpret input");
  }
  if (typeof input === "number") {
    if (input === 0 || input === 1) return ok(input === 1);
    return Number.isInteger(input)
      ? falha("bool_parsing", "Input should be a valid boolean, unable to interpret input")
      : falha("bool_type", "Input should be a valid boolean");
  }
  return falha("bool_type", "Input should be a valid boolean");
}

type Decimal = { sign: bigint; coefficient: bigint; exponent: number; digits: number };

function decompor(text: string): Decimal | undefined {
  const match = DECIMAL.exec(text);
  if (!match) return undefined;
  const [, sign, whole = "", fraction = "", exponent = "0"] = match;
  if (!whole && !fraction) return undefined;
  const digits = `${whole}${fraction}`.replaceAll("_", "").replace(/^0+(?=\d)/, "");
  return {
    sign: sign === "-" ? -1n : 1n,
    coefficient: BigInt(digits),
    exponent: Number(exponent) - fraction.length,
    digits: digits.length,
  };
}

function comparar(a: Decimal, b: Decimal) {
  const scale = Math.min(a.exponent, b.exponent);
  const left = a.sign * a.coefficient * 10n ** BigInt(a.exponent - scale);
  const right = b.sign * b.coefficient * 10n ** BigInt(b.exponent - scale);
  return left < right ? -1 : left > right ? 1 : 0;
}

export function lerDecimal(input: unknown, rules: RegrasDecimal = {}): Resultado<string> {
  let text: string;
  if (typeof input === "number") text = Number.isFinite(input) ? String(input) : "nan";
  else if (typeof input === "string") text = input.trim();
  else return falha("decimal_type", "Decimal input should be an integer, float, string or Decimal object");
  const value = decompor(text);
  if (!value) {
    return FLOAT_ESPECIAL.test(text)
      ? falha("finite_number", "Input should be a finite number")
      : falha("decimal_parsing", "Input should be a valid decimal");
  }
  const decimals = value.exponent < 0 ? -value.exponent : 0;
  const total = value.exponent >= 0 ? value.digits + value.exponent : Math.max(value.digits, decimals);
  const { maxDigits, decimalPlaces } = rules;
  if (maxDigits !== undefined && total > maxDigits) {
    return falha("decimal_max_digits",
      `Decimal input should have no more than ${maxDigits} ${plural(maxDigits, "digit", "digits")} in total`,
      { max_digits: maxDigits });
  }
  if (decimalPlaces !== undefined && decimals > decimalPlaces) {
    return falha("decimal_max_places",
      `Decimal input should have no more than ${decimalPlaces} decimal ${plural(decimalPlaces, "place", "places")}`,
      { decimal_places: decimalPlaces });
  }
  if (maxDigits !== undefined && decimalPlaces !== undefined && total - decimals > maxDigits - decimalPlaces) {
    const whole = maxDigits - decimalPlaces;
    return falha("decimal_whole_digits",
      `Decimal input should have no more than ${whole} ${plural(whole, "digit", "digits")} before the decimal point`,
      { whole_digits: whole });
  }
  for (const [key, text_, test] of NUMERO_LIMITES) {
    const limit = rules[key];
    if (limit === undefined) continue;
    const reference = decompor(String(limit)) as Decimal;
    const order = comparar(value, reference);
    const passed = test(order, 0);
    if (!passed) return falha(TIPO_DO_LIMITE[key], `Input should be ${text_} ${limit}`, { [key]: limit });
  }
  return ok(text.replaceAll("_", ""));
}

export function lerTexto(input: unknown, rules: RegrasTexto = {}): Resultado<string> {
  if (typeof input !== "string") return falha("string_type", "Input should be a valid string");
  const length = [...input].length;
  const { minLength, maxLength, pattern } = rules;
  if (minLength !== undefined && length < minLength) {
    return falha("string_too_short",
      `String should have at least ${minLength} ${plural(minLength, "character", "characters")}`,
      { min_length: minLength });
  }
  if (maxLength !== undefined && length > maxLength) {
    return falha("string_too_long",
      `String should have at most ${maxLength} ${plural(maxLength, "character", "characters")}`,
      { max_length: maxLength });
  }
  if (pattern && !new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, "")).test(input)) {
    return falha("string_pattern_mismatch", `String should match pattern '${pattern.source}'`, { pattern: pattern.source });
  }
  return ok(input);
}

export function lerValor(
  input: unknown, rules: RegrasValor, texto: RegrasTexto = { pattern: rules.pattern },
): Resultado<string> {
  const text = lerTexto(input, texto);
  if (!text.ok || rules.valido(text.value)) return text;
  return falha("value_error", `Value error, ${rules.mensagem}`, { error: {} });
}

export function lerLiteral(input: unknown, values: readonly unknown[], type = "literal_error"): Resultado<unknown> {
  if (values.includes(input)) return ok(input);
  const expected = esperados(values);
  return falha(type, `Input should be ${expected}`, { expected });
}

export function lerLista(input: unknown, rules: { minLength?: number; maxLength?: number } = {}): Resultado<unknown[]> {
  if (!Array.isArray(input)) return falha("list_type", "Input should be a valid list");
  const { minLength, maxLength } = rules;
  const actual = input.length;
  if (minLength !== undefined && actual < minLength) {
    return falha("too_short",
      `List should have at least ${minLength} ${plural(minLength, "item", "items")} after validation, not ${actual}`,
      { field_type: "List", min_length: minLength, actual_length: actual });
  }
  if (maxLength !== undefined && actual > maxLength) {
    return falha("too_long",
      `List should have at most ${maxLength} ${plural(maxLength, "item", "items")} after validation, not ${actual}`,
      { field_type: "List", max_length: maxLength, actual_length: actual });
  }
  return ok(input);
}

export type Loc = (string | number)[];

const naoFinito = (value: unknown): boolean => {
  if (typeof value === "number") return !Number.isFinite(value);
  if (Array.isArray(value)) return value.some(naoFinito);
  return typeof value === "object" && value !== null && Object.values(value).some(naoFinito);
};

const textoNaoFinito = (value: number) => (Number.isNaN(value) ? "NaN" : value > 0 ? "Infinity" : "-Infinity");

export function serializavel(value: unknown): unknown {
  if (!naoFinito(value)) return value;
  if (typeof value === "number") return textoNaoFinito(value);
  if (Array.isArray(value)) return value.map(serializavel);
  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as object)) {
    Object.defineProperty(copy, key, { value: serializavel(item), enumerable: true, writable: true, configurable: true });
  }
  return copy;
}

export const faltando = (loc: Loc, input: unknown = null) =>
  ({ type: "missing", loc, msg: "Field required", input: serializavel(input) });

export const erro = (loc: Loc, input: unknown, { type, msg, ctx }: Falha) =>
  ({ type, loc, msg, input: serializavel(input), ...(ctx ? { ctx } : {}) });

export function IsPydanticDecimal(rules: RegrasDecimal = {}, options?: ValidationOptions) {
  return (target: object, propertyName: string) => registerDecorator({
    name: "pydanticDecimal",
    target: target.constructor,
    propertyName,
    constraints: [rules],
    options,
    validator: {
      validate: (value: unknown) => lerDecimal(value, rules).ok,
      defaultMessage: () => "$property must be a valid decimal",
    },
  });
}

export function IsPydanticValueError(rules: RegrasValor, options?: ValidationOptions) {
  return (target: object, propertyName: string) => registerDecorator({
    name: "pydanticValueError",
    target: target.constructor,
    propertyName,
    constraints: [rules],
    options,
    validator: {
      validate: (value: unknown) => lerValor(value, rules).ok,
      defaultMessage: () => rules.mensagem,
    },
  });
}

type RegrasParametro = { padrao?: unknown; opcional?: boolean } & (
  | ({ tipo: "inteiro" } & Limites)
  | ({ tipo: "numero" } & Limites)
  | ({ tipo: "decimal" } & RegrasDecimal)
  | { tipo: "booleano" }
  | ({ tipo: "texto" } & RegrasTexto)
  | { tipo: "literal"; valores: readonly unknown[] }
);

class ParametroPydantic implements PipeTransform {
  constructor(private readonly rules: RegrasParametro) {}

  transform(raw: unknown, metadata: ArgumentMetadata) {
    const loc = [metadata.type === "param" ? "path" : metadata.type, metadata.data ?? ""];
    const input = Array.isArray(raw) ? raw[raw.length - 1] : raw;
    if (input === undefined) {
      if (this.rules.padrao !== undefined) return this.rules.padrao;
      if (this.rules.opcional) return undefined;
      throw new UnprocessableEntityException({ detail: [faltando(loc)] });
    }
    const result = this.ler(input);
    if (result.ok) return result.value;
    throw new UnprocessableEntityException({ detail: [erro(loc, input, result)] });
  }

  private ler(input: unknown): Resultado<unknown> {
    const rules = this.rules;
    switch (rules.tipo) {
      case "inteiro": return lerInteiro(input, rules);
      case "numero": return lerNumero(input, rules);
      case "decimal": return lerDecimal(input, rules);
      case "booleano": return lerBooleano(input);
      case "texto": return lerTexto(input, rules);
      case "literal": return lerLiteral(input, rules.valores);
    }
  }
}

export const parametro = (rules: RegrasParametro): PipeTransform => new ParametroPydantic(rules);
