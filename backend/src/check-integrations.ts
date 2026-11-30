import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule } from "./infra/config/config.module";
import { readConfig } from "./infra/config/config";
import { IntegrationsService } from "./infra/integrations/integrations.service";
import { logger } from "./infra/logging/log";

@Module({ providers: [IntegrationsService] })
class DiagnosticsModule {}

async function main() {
  const app = await NestFactory.createApplicationContext({
    module: DiagnosticsModule,
    imports: [ConfigModule.register(readConfig())],
  }, { logger, abortOnError: false });
  try {
    const checks = await app.get(IntegrationsService).checkOptional();
    logger.log(checks, "Integrações");
    if (Object.values(checks).includes("rejected")) process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void main().catch(() => {
  logger.error("Falha ao verificar integrações");
  process.exitCode = 1;
});
