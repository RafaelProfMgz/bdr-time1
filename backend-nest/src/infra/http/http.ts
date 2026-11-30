import { randomUUID } from "node:crypto";
import {
  Catch, HttpException, UnprocessableEntityException, ValidationPipe,
  type ArgumentMetadata, type ArgumentsHost, type ExceptionFilter, type ValidationError,
} from "@nestjs/common";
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
