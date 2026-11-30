import "reflect-metadata";
import { createApi } from "./app";
import { readConfig } from "./infra/config/config";
import { logger } from "./infra/logging/log";

async function main() {
  const config = readConfig();
  const app = await createApi(config);
  app.enableShutdownHooks();
  await app.listen(config.port, "0.0.0.0");
}

void main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : "Falha ao iniciar a API");
  process.exitCode = 1;
});
