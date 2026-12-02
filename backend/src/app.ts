import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { readConfig, type Config } from "./infra/config/config";
import { AppModule } from "./app.module";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation, traceRequest } from "./infra/http/http";
import { registrarSchemasPadrao } from "./infra/http/openapi";
import { logger } from "./infra/logging/log";

export async function createApi(config: Config = readConfig()) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config), {
    logger,
    abortOnError: false,
    bodyParser: false,
  });

  app.use(traceRequest);
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type", "X-Empresa-Id", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id"],
  });
  legacyJsonBody(app, config.httpMaxCorpoBytes);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  SwaggerModule.setup("docs", app, () => registrarSchemasPadrao(SwaggerModule.createDocument(app,
    new DocumentBuilder().setTitle("Traço API").setVersion("0.1.0").addBearerAuth({ type: "http", scheme: "bearer" }, "HTTPBearer").build(), {
      operationIdFactory: (_, method) => ({
        health: "health_health_get",
        ready: "ready_health_ready_get",
      })[method] ?? method,
    })), { jsonDocumentUrl: "openapi.json", raw: ["json"] });
  return app;
}
