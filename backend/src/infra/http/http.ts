import { randomUUID } from "node:crypto";
import {
  Catch, HttpException, PayloadTooLargeException, UnprocessableEntityException, ValidationPipe,
  type ArgumentMetadata, type ArgumentsHost, type ExceptionFilter,
} from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ApiExtension } from "@nestjs/swagger";
import type { NextFunction, Request, Response } from "express";
import { getMetadataStorage, ValidationTypes, type ValidationError, type ValidatorOptions } from "class-validator";
import { LIMITE_CORPO_PADRAO_BYTES } from "../config/config";
import { logger, requestContext } from "../logging/log";
import {
  erro, faltando, lerBooleano, lerDecimal, lerInteiro, lerLista, lerLiteral, lerNumero, lerTexto, lerValor,
  type Falha, type Limites, type Loc, type RegrasDecimal, type RegrasTexto, type RegrasValor, type Resultado,
} from "./pydantic";

export const ApiPermissao = (permission: string) => ApiExtension("x-permissao", permission);

export function traceRequest(request: Request, response: Response, next: NextFunction) {
  const provided = request.get("X-Request-Id");
  const id = provided && /^[a-zA-Z0-9._-]{1,80}$/.test(provided) ? provided : randomUUID();
  const start = performance.now();
  response.setHeader("X-Request-Id", id);
  response.once("finish", () => requestContext.run(id, () => logger.log({
    method: request.method,
    status: response.statusCode,
    duration_ms: Math.round(performance.now() - start),
  }, "HTTP")));
  requestContext.run(id, next);
}

@Catch()
export class FastApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return;
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const body = exception instanceof HttpException ? exception.getResponse() : undefined;
    const detail = typeof body === "string" ? body :
      (body as { detail?: unknown; message?: unknown } | undefined)?.detail ??
      (body as { message?: unknown } | undefined)?.message ?? "Internal Server Error";
    if (status === 401) response.setHeader("WWW-Authenticate", "Bearer");
    if (status === 500) logger.error("Falha interna na requisição");
    response.status(status).json({ detail });
  }
}

type Registro = Record<string, unknown>;
type Tipo = "str" | "int" | "float" | "bool" | "decimal" | "list" | "literal" | "enum" | "dict";
type Especificacao = {
  tipo?: Tipo;
  texto: RegrasTexto;
  limites: Limites;
  decimal: RegrasDecimal;
  valor?: RegrasValor;
  lista: { minLength?: number; maxLength?: number };
  valores: readonly unknown[];
  cada: boolean;
};

type Classe = abstract new (...args: never[]) => object;

const especificacoes = new WeakMap<Classe, Map<string, Especificacao>>();

const registro = (value: unknown): value is Registro =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function especificacoesDe(classe: Classe) {
  const cached = especificacoes.get(classe);
  if (cached) return cached;
  const porPropriedade = new Map<string, Especificacao>();
  for (const meta of getMetadataStorage().getTargetValidationMetadatas(classe, "", false, false)) {
    const spec = porPropriedade.get(meta.propertyName) ?? {
      texto: {}, limites: {}, decimal: {}, lista: {}, valores: [], cada: false,
    };
    porPropriedade.set(meta.propertyName, spec);
    const [a, b] = (meta.constraints ?? []) as unknown[];
    if (meta.each && meta.type !== ValidationTypes.NESTED_VALIDATION) spec.cada = true;
    if (meta.type === ValidationTypes.NESTED_VALIDATION) spec.tipo ??= meta.each ? "list" : "dict";
    switch (meta.name) {
      case "isString": spec.tipo = "str"; break;
      case "minLength": spec.tipo ??= "str"; spec.texto.minLength = a as number; break;
      case "maxLength": spec.tipo ??= "str"; spec.texto.maxLength = a as number; break;
      case "isLength":
        spec.tipo ??= "str"; spec.texto.minLength = a as number;
        if (b !== undefined) spec.texto.maxLength = b as number;
        break;
      case "isNotEmpty": spec.tipo ??= "str"; spec.texto.minLength ??= 1; break;
      case "matches":
        spec.tipo ??= "str";
        spec.texto.pattern = a instanceof RegExp ? a : new RegExp(a as string, b as string | undefined);
        break;
      case "isInt": spec.tipo = "int"; break;
      case "isNumber":
        spec.tipo = "float";
        meta.constraints = [{ ...(a as object | undefined), allowNaN: true, allowInfinity: true }];
        break;
      case "isBoolean": spec.tipo = "bool"; break;
      case "pydanticDecimal": spec.tipo = "decimal"; spec.decimal = a as RegrasDecimal; break;
      case "isDecimal": {
        spec.tipo = "decimal";
        const places = (a as { decimal_digits?: string } | undefined)?.decimal_digits?.split(",").pop();
        if (places && /^\d+$/.test(places)) spec.decimal = { decimalPlaces: Number(places) };
        break;
      }
      case "min": spec.limites.ge = a as number; break;
      case "max": spec.limites.le = a as number; break;
      case "isPositive": spec.limites.gt = 0; break;
      case "isNegative": spec.limites.lt = 0; break;
      case "pydanticValueError":
        spec.tipo = "str"; spec.valor = a as RegrasValor; spec.texto.pattern = (a as RegrasValor).pattern;
        break;
      case "isIn": if (spec.valor === undefined) { spec.tipo = "literal"; spec.valores = a as unknown[]; } break;
      case "isEnum": spec.tipo = "enum"; spec.valores = b as unknown[]; break;
      case "isArray": spec.tipo = "list"; break;
      case "arrayMinSize": spec.tipo = "list"; spec.lista.minLength = a as number; break;
      case "arrayMaxSize": spec.tipo = "list"; spec.lista.maxLength = a as number; break;
      case "isObject": spec.tipo ??= "dict"; break;
    }
  }
  especificacoes.set(classe, porPropriedade);
  return porPropriedade;
}

const MODELO_ESPERADO: Falha = {
  type: "model_attributes_type",
  msg: "Input should be a valid dictionary or object to extract fields from",
};

function classificar(spec: Especificacao, input: unknown): Falha | undefined {
  if (spec.cada) return undefined;
  let result: Resultado<unknown>;
  switch (spec.tipo) {
    case "str": result = spec.valor ? lerValor(input, spec.valor, spec.texto) : lerTexto(input, spec.texto); break;
    case "int": result = lerInteiro(input, spec.limites); break;
    case "float": result = lerNumero(input, spec.limites); break;
    case "bool": result = lerBooleano(input); break;
    case "decimal": result = lerDecimal(input, { ...spec.decimal, ...spec.limites }); break;
    case "literal": result = lerLiteral(input, spec.valores); break;
    case "enum": result = lerLiteral(input, spec.valores, "enum"); break;
    case "list": result = lerLista(input, spec.lista); break;
    case "dict": return registro(input) ? undefined : MODELO_ESPERADO;
    default: return undefined;
  }
  return result.ok ? undefined : result;
}

function coagir(entity: unknown) {
  if (Array.isArray(entity)) return entity.forEach(coagir);
  if (!registro(entity) || entity.constructor === Object) return;
  const specs = especificacoesDe(entity.constructor as Classe);
  for (const [property, value] of Object.entries(entity)) {
    if (value === undefined || value === null) continue;
    const tipo = specs.get(property)?.tipo;
    const result = tipo === "int" ? lerInteiro(value) : tipo === "float" ? lerNumero(value) :
      tipo === "bool" ? lerBooleano(value) : tipo === "decimal" ? lerDecimal(value) : undefined;
    if (result?.ok) entity[property] = result.value;
    else if (!result) coagir(value);
  }
}

class ValidacaoFalhou extends Error {
  constructor(readonly errors: ValidationError[]) {
    super("Falha de validação");
  }
}

function issues(errors: ValidationError[], prefix: Loc, parent: unknown): object[] {
  return errors.flatMap((error) => {
    const { property, constraints, children = [] } = error;
    const loc = [...prefix, Array.isArray(parent) ? Number(property) : property];
    const indexed = Array.isArray(parent) || registro(parent);
    const input = indexed ? (parent as Registro)[property] : error.value;
    const nested = issues(children, loc, input);
    if (!constraints) return nested;
    if (input === undefined) return [faltando(loc, parent ?? null)];
    const spec = error.target ? especificacoesDe(error.target.constructor as Classe).get(property) : undefined;
    const medido = spec?.tipo === "str" && typeof error.value === "string" ? error.value : input;
    const failure = (spec && classificar(spec, medido)) ?? ("nestedValidation" in constraints ? MODELO_ESPERADO : undefined);
    const own = erro(loc, input, failure ?? { type: "value_error", msg: Object.values(constraints)[0] });
    if (failure?.type === "too_long" || failure?.type === "list_type") return [own];
    return failure?.type === "too_short" && nested.length ? nested : [own, ...nested];
  });
}

class LegacyValidationPipe extends ValidationPipe {
  override async transform(value: unknown, metadata: ArgumentMetadata) {
    const source = metadata.type === "param" ? "path" : metadata.type;
    if (!this.toValidate(metadata)) {
      return source === "query" || source === "path" ? value : super.transform(value, metadata);
    }
    if (source === "body" && !registro(value)) {
      throw new UnprocessableEntityException({
        detail: [value === undefined ? faltando(["body"]) : erro(["body"], value, MODELO_ESPERADO)],
      });
    }
    try {
      return await super.transform(value, metadata);
    } catch (error) {
      if (!(error instanceof ValidacaoFalhou)) throw error;
      throw new UnprocessableEntityException({ detail: issues(error.errors, [source], value) });
    }
  }

  protected override validate(object: object, validatorOptions?: ValidatorOptions) {
    coagir(object);
    return super.validate(object, validatorOptions);
  }
}

export function legacyValidation() {
  return new LegacyValidationPipe({
    transform: true,
    validationError: { target: true, value: true },
    exceptionFactory: (errors: ValidationError[]) => new ValidacaoFalhou(errors),
  });
}

class JsonFailure extends Error {
  constructor(readonly error: string, readonly position: number) {
    super(error);
  }
}

const JSON_NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?/y;
const JSON_LITERAIS: readonly (readonly [string, unknown])[] = [
  ["null", null], ["true", true], ["false", false], ["NaN", Number.NaN],
  ["Infinity", Number.POSITIVE_INFINITY], ["-Infinity", Number.NEGATIVE_INFINITY],
];
const JSON_WHITESPACE = " \t\n\r";
const JSON_ESCAPES = new Map([
  ["\"", "\""], ["\\", "\\"], ["/", "/"], ["b", "\b"], ["f", "\f"], ["n", "\n"], ["r", "\r"], ["t", "\t"],
]);

export type AnaliseJson = { ok: true; value: unknown } | { ok: false; error: string; position: number };

export function pythonJsonParse(text: string): AnaliseJson {
  let at = 0;
  const fail = (error: string, position = at): never => {
    throw new JsonFailure(error, position);
  };
  const skip = () => {
    while (at < text.length && JSON_WHITESPACE.includes(text[at])) at++;
  };

  function string(): string {
    const begin = at++;
    let result = "";
    for (;;) {
      const char = text[at];
      if (char === undefined) return fail("Unterminated string starting at", begin);
      if (char === "\"") {
        at++;
        return result;
      }
      if (char < " ") return fail("Invalid control character at");
      if (char !== "\\") {
        result += char;
        at++;
        continue;
      }
      const escape = text[at + 1];
      if (escape === undefined) return fail("Unterminated string starting at", begin);
      if (escape === "u") {
        const hex = text.slice(at + 2, at + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) return fail("Invalid \\uXXXX escape", at + 1);
        result += String.fromCharCode(Number.parseInt(hex, 16));
        at += 6;
      } else {
        const decoded = JSON_ESCAPES.get(escape);
        if (decoded === undefined) return fail("Invalid \\escape");
        result += decoded;
        at += 2;
      }
    }
  }

  function object(): Registro {
    at++;
    skip();
    const result: Registro = {};
    if (text[at] === "}") {
      at++;
      return result;
    }
    for (;;) {
      if (text[at] !== "\"") fail("Expecting property name enclosed in double quotes");
      const key = string();
      skip();
      if (text[at] !== ":") fail("Expecting ':' delimiter");
      at++;
      skip();
      Object.defineProperty(result, key, { value: value(), enumerable: true, writable: true, configurable: true });
      skip();
      const next = text[at];
      if (next === "}") {
        at++;
        return result;
      }
      if (next !== ",") fail("Expecting ',' delimiter");
      at++;
      skip();
    }
  }

  function array(): unknown[] {
    at++;
    skip();
    const result: unknown[] = [];
    if (text[at] === "]") {
      at++;
      return result;
    }
    for (;;) {
      result.push(value());
      skip();
      const next = text[at];
      if (next === "]") {
        at++;
        return result;
      }
      if (next !== ",") fail("Expecting ',' delimiter");
      at++;
      skip();
    }
  }

  function value(): unknown {
    const char = text[at];
    if (char === "\"") return string();
    if (char === "{") return object();
    if (char === "[") return array();
    const literal = JSON_LITERAIS.find(([candidate]) => text.startsWith(candidate, at));
    if (literal) {
      at += literal[0].length;
      return literal[1];
    }
    JSON_NUMBER.lastIndex = at;
    const number = JSON_NUMBER.exec(text);
    if (!number) return fail("Expecting value");
    at += number[0].length;
    return Number(number[0]);
  }

  try {
    skip();
    const result = value();
    skip();
    if (at < text.length) fail("Extra data");
    return { ok: true, value: result };
  } catch (error) {
    if (!(error instanceof JsonFailure)) throw error;
    return { ok: false, error: error.error, position: Array.from(text.slice(0, error.position)).length };
  }
}

export function pythonJsonError(text: string): { error: string; position: number } | undefined {
  const analise = pythonJsonParse(text);
  return analise.ok ? undefined : { error: analise.error, position: analise.position };
}

function jsonDecodeErrors(error: unknown, request: Request, _response: Response, next: NextFunction) {
  const parse = error as { type?: unknown; body?: unknown };
  const analise = error instanceof SyntaxError && parse.type === "entity.parse.failed" && typeof parse.body === "string"
    ? pythonJsonParse(parse.body)
    : undefined;
  if (analise?.ok) {
    request.body = analise.value;
    return next();
  }
  next(analise ? new UnprocessableEntityException({
    detail: [{
      type: "json_invalid",
      loc: ["body", analise.position],
      msg: "JSON decode error",
      input: {},
      ctx: { error: analise.error },
    }],
  }) : error);
}

const CORPO_VAZIO = Symbol("corpoVazio");

function ausenciaDeCorpo(request: Request, _response: Response, next: NextFunction) {
  if ((request as unknown as Record<symbol, unknown>)[CORPO_VAZIO]) request.body = undefined;
  next();
}

function corpoGrandeDemais(limite: number) {
  return (error: unknown, _request: Request, _response: Response, next: NextFunction) => {
    const falha = error as { type?: unknown };
    next(falha?.type === "entity.too.large" ? new PayloadTooLargeException({
      detail: `Corpo da requisição maior que o limite de ${limite} bytes`,
    }) : error);
  };
}

export function legacyJsonBody(app: NestExpressApplication, limite = LIMITE_CORPO_PADRAO_BYTES) {
  app.useBodyParser("json", {
    limit: limite,
    strict: false,
    verify: (request: object, _response: unknown, buffer: Buffer) => {
      if (buffer.length === 0) (request as Record<symbol, unknown>)[CORPO_VAZIO] = true;
    },
  });
  app.useBodyParser("urlencoded", { extended: true, limit: limite });
  app.use(ausenciaDeCorpo);
  app.use(corpoGrandeDemais(limite));
  app.use(jsonDecodeErrors);
}
