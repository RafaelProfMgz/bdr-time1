import { AsyncLocalStorage } from "node:async_hooks";
import type { LoggerService } from "@nestjs/common";

export const requestContext = new AsyncLocalStorage<string>();

function write(level: string, message: unknown, context?: string) {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    context,
    request_id: requestContext.getStore(),
  }));
}

export const logger = {
  log: (message: unknown, context?: string) => write("info", message, context),
  warn: (message: unknown, context?: string) => write("warn", message, context),
  error: (message: unknown, _trace?: string, context?: string) => write("error", message, context),
} satisfies LoggerService;
