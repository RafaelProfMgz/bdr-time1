import { randomUUID } from "node:crypto";
import {
  Catch, HttpException, UnprocessableEntityException, ValidationPipe,
  type ArgumentMetadata, type ArgumentsHost, type ExceptionFilter, type ValidationError,
} from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ApiExtension } from "@nestjs/swagger";
import type { NextFunction, Request, Response } from "express";
import { logger, requestContext } from "../logging/log";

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

function issues(errors: ValidationError[], prefix: string[]): object[] {
  return errors.flatMap(({ property, constraints, children, value }) => {
    const loc = [...prefix, property];
    const failures = Object.entries(constraints ?? {});
    const errorsHere = value === undefined && failures.length
      ? [{ type: "missing", loc, msg: "Field required" }]
      : failures.map(([constraint, msg]) => ({
        type: constraint === "isString" ? "string_type" : "value_error",
        loc, msg, input: value,
      }));
    return [...errorsHere, ...issues(children ?? [], loc)];
  });
}

class LegacyValidationPipe extends ValidationPipe {
  override async transform(value: unknown, metadata: ArgumentMetadata) {
    try {
      return await super.transform(value, metadata);
    } catch (error) {
      if (!(error instanceof UnprocessableEntityException)) throw error;
      const { detail } = error.getResponse() as { detail: { loc: string[] }[] };
      const source = metadata.type === "param" ? "path" : metadata.type;
      throw new UnprocessableEntityException({
        detail: detail.map((issue) => ({ ...issue, loc: [source, ...issue.loc] })),
      });
    }
  }
}

export function legacyValidation() {
  return new LegacyValidationPipe({
    transform: true,
    validationError: { target: false },
    exceptionFactory: (errors: ValidationError[]) => new UnprocessableEntityException({
      detail: issues(errors, []),
    }),
  });
}

class JsonFailure extends Error {
  constructor(readonly error: string, readonly position: number) {
    super(error);
  }
}

const JSON_NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?/y;
const JSON_LITERALS = ["null", "true", "false", "NaN", "Infinity", "-Infinity"];
const JSON_WHITESPACE = " \t\n\r";
const JSON_ESCAPES = "\"\\/bfnrt";

export function pythonJsonError(text: string): { error: string; position: number } | undefined {
  let at = 0;
  const fail = (error: string, position = at): never => {
    throw new JsonFailure(error, position);
  };
  const skip = () => {
    while (at < text.length && JSON_WHITESPACE.includes(text[at])) at++;
  };

  function string() {
    const begin = at++;
    for (;;) {
      const char = text[at];
      if (char === undefined) fail("Unterminated string starting at", begin);
      if (char === "\"") {
        at++;
        return;
      }
      if (char < " ") fail("Invalid control character at");
      if (char !== "\\") {
        at++;
        continue;
      }
      const escape = text[at + 1];
      if (escape === undefined) fail("Unterminated string starting at", begin);
      if (escape === "u") {
        if (!/^[0-9a-fA-F]{4}$/.test(text.slice(at + 2, at + 6))) fail("Invalid \\uXXXX escape", at + 1);
        at += 6;
      } else if (JSON_ESCAPES.includes(escape)) {
        at += 2;
      } else {
        fail("Invalid \\escape");
      }
    }
  }

  function object() {
    at++;
    skip();
    if (text[at] === "}") {
      at++;
      return;
    }
    for (;;) {
      if (text[at] !== "\"") fail("Expecting property name enclosed in double quotes");
      string();
      skip();
      if (text[at] !== ":") fail("Expecting ':' delimiter");
      at++;
      skip();
      value();
      skip();
      const next = text[at];
      if (next === "}") {
        at++;
        return;
      }
      if (next !== ",") fail("Expecting ',' delimiter");
      at++;
      skip();
    }
  }

  function array() {
    at++;
    skip();
    if (text[at] === "]") {
      at++;
      return;
    }
    for (;;) {
      value();
      skip();
      const next = text[at];
      if (next === "]") {
        at++;
        return;
      }
      if (next !== ",") fail("Expecting ',' delimiter");
      at++;
      skip();
    }
  }

  function value() {
    const char = text[at];
    if (char === "\"") return string();
    if (char === "{") return object();
    if (char === "[") return array();
    const literal = JSON_LITERALS.find((candidate) => text.startsWith(candidate, at));
    if (literal) {
      at += literal.length;
      return;
    }
    JSON_NUMBER.lastIndex = at;
    const number = JSON_NUMBER.exec(text);
    if (!number) return fail("Expecting value");
    at += number[0].length;
  }

  try {
    skip();
    value();
    skip();
    if (at < text.length) fail("Extra data");
  } catch (error) {
    if (!(error instanceof JsonFailure)) throw error;
    return { error: error.error, position: Array.from(text.slice(0, error.position)).length };
  }
  return undefined;
}

function jsonDecodeErrors(error: unknown, _request: Request, _response: Response, next: NextFunction) {
  const parse = error as { type?: unknown; body?: unknown };
  const failure = error instanceof SyntaxError && parse.type === "entity.parse.failed" && typeof parse.body === "string"
    ? pythonJsonError(parse.body)
    : undefined;
  next(failure ? new UnprocessableEntityException({
    detail: [{
      type: "json_invalid",
      loc: ["body", failure.position],
      msg: "JSON decode error",
      input: {},
      ctx: { error: failure.error },
    }],
  }) : error);
}

export function legacyJsonBody(app: NestExpressApplication) {
  app.useBodyParser("json");
  app.useBodyParser("urlencoded", { extended: true });
  app.use(jsonDecodeErrors);
}
