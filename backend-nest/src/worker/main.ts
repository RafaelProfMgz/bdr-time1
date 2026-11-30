import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { readConfig } from "../infra/config/config";
import { logger } from "../infra/logging/log";
import { WorkerModule } from "./worker.module";
import { workerAtivo, WORKER_NEST_ATIVO } from "./worker.config";

async function main() {
  if (!workerAtivo()) {
    logger.log(`Worker NestJS desligado: defina ${WORKER_NEST_ATIVO}=true para consumir a fila`, "Worker");
    return;
  }
  const app = await NestFactory.createApplicationContext(WorkerModule.register(readConfig()), {
    logger,
    abortOnError: false,
  });
  app.enableShutdownHooks();
}

void main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : "Falha ao iniciar o worker");
  process.exitCode = 1;
});
