import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { IsString } from "class-validator";
import { Body, Controller, Delete, HttpCode, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { createApi } from "../src/app";
import { readConfig } from "../src/infra/config/config";
import { PostgresService } from "../src/infra/database/postgres.service";
import { ApiPermissao, FastApiExceptionFilter, legacyValidation } from "../src/infra/http/http";

const env = {
  APP_ENV: "local",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  DB_HOST: "127.0.0.1",
  DB_NAME: "traco",
  DB_APP_USER: "traco_app",
  DB_APP_PASSWORD: "local",
};

test("configuração do emulador e papel de runtime", () => {
  assert.equal(readConfig(env).firebase.projectId, "demo-traco");
  assert.throws(() => readConfig({ ...env, APP_ENV: "hml" }), /exige APP_ENV=local/);
  assert.throws(() => readConfig({ ...env, DB_USER: env.DB_APP_USER }), /separado/);
});

test("sondas HTTP e contrato OpenAPI durante falha do banco", async (t) => {
  const app = await createApi(readConfig(env));
  t.after(() => app.close());
  const db = t.mock.method(app.get(PostgresService), "assertReady", async () => {});
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  const live = await fetch(`${base}/health`, { headers: { "X-Request-Id": "health-test" } });
  assert.equal(live.status, 200);
  assert.equal(live.headers.get("X-Request-Id"), "health-test");
  assert.deepEqual(await live.json(), { status: "ok" });
  assert.equal(db.mock.callCount(), 0);

  const ready = await fetch(`${base}/health/ready`);
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: "ok", database: "ok" });
  db.mock.mockImplementation(async () => { throw new Error("db offline"); });
  const unavailable = await fetch(`${base}/health/ready`);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { detail: "database unavailable" });
  assert.equal((await fetch(`${base}/health`)).status, 200);

  const preflight = await fetch(`${base}/health`, {
    method: "OPTIONS",
    headers: { Origin: "http://localhost:3000", "Access-Control-Request-Method": "GET" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(await preflight.text(), "");
  assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:3000");

  const legacy = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8"));
  const document = await (await fetch(`${base}/openapi.json`)).json();
  for (const path of ["/health", "/health/ready"]) {
    const expected = legacy.paths[path].get;
    const actual = document.paths[path].get;
    assert.deepEqual(actual.tags, expected.tags);
    assert.equal(actual.operationId, expected.operationId);
    assert.deepEqual(actual.responses["200"].content, expected.responses["200"].content);
  }
  for (const path of ["/auth/me", "/planos", "/empresas", "/empresas/ativa", "/membros"]) {
    for (const method of Object.keys(legacy.paths[path])) {
      const expected = legacy.paths[path][method];
      const actual = document.paths[path][method];
      assert.equal(actual.operationId, expected.operationId);
      assert.deepEqual(actual.security ?? [], expected.security);
      assert.equal(actual["x-permissao"], expected["x-permissao"]);
      for (const status of Object.keys(expected.responses)) {
        assert.ok(actual.responses[status], `${method} ${path} precisa documentar ${status}`);
      }
    }
  }
  assert.equal((await fetch(`${base}/docs`)).status, 200);
});

class Input {
  @IsString()
  nome!: string;
}

@Controller("contrato")
class ContractController {
  @Post()
  @ApiPermissao("orcamento:criar")
  create(@Body() input: Input) {
    return input;
  }

  @Delete()
  @HttpCode(204)
  remove() {}
}

@Module({ controllers: [ContractController] })
class ContractModule {}

test("respostas HTTP 422 e 204 e extensão de permissão", async (t) => {
  const app = await NestFactory.create(ContractModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  const invalid = await fetch(`${base}/contrato`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), {
    detail: [{ type: "missing", loc: ["body", "nome"], msg: "Field required", input: {} }],
  });

  const deleted = await fetch(`${base}/contrato`, { method: "DELETE" });
  assert.equal(deleted.status, 204);
  assert.equal(await deleted.text(), "");

  const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  const operation = document.paths["/contrato"].post;
  assert.ok(operation && "x-permissao" in operation);
  assert.equal(operation["x-permissao"], "orcamento:criar");
});
