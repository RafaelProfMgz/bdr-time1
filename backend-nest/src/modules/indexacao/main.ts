import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { readConfig } from "../../infra/config/config";
import { logger } from "../../infra/logging/log";
import { indexadorAtivo, INDEXADOR_NEST_ATIVO } from "./indexacao.config";
import { ExecutorIndexacao, IndexacaoModule } from "./indexacao.module";

async function main() {
  if (!indexadorAtivo()) {
    logger.log(`Indexador NestJS desligado: defina ${INDEXADOR_NEST_ATIVO}=true para indexar`, "Indexacao");
    return;
  }
  const app = await NestFactory.createApplicationContext(IndexacaoModule.register(readConfig()), {
    logger,
    abortOnError: false,
  });
  app.enableShutdownHooks();
  try {
    await app.get(ExecutorIndexacao).executar();
  } catch (erro) {
    logger.error(erro instanceof Error ? erro.message : "Falha no indexador", undefined, "Indexacao");
    process.exitCode = 1;
  }
  await app.close();
}

void main().catch((erro: unknown) => {
  logger.error(erro instanceof Error ? erro.message : "Falha ao iniciar o indexador");
  process.exitCode = 1;
});
