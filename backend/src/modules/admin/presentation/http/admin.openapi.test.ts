import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { AdminService } from "../../application/admin.service";
import { AdminController } from "./admin.controller";

type Esquema = Record<string, unknown>;
type Operacao = {
  operationId: string; tags: string[]; summary?: string; description?: string; parameters?: unknown[];
  responses: Record<string, { description?: string; content?: Record<string, { schema: Esquema }> }>;
};
type Documento = { paths: Record<string, Record<string, Operacao>>; components: { schemas: Record<string, Esquema> } };

const COMPONENTES = [
  "CustosDaPlataforma", "CustoDoMes", "CustoPorServico", "CustoDoDia", "UsoDaPlataforma", "MetricaDeUso", "PontoDaSerie",
  "SaudeDaPlataforma", "ComponenteDeSaude", "EstadoDaFila", "ErroAdmin",
];

const resumoDaOperacao = (o: Operacao) => ({
  operationId: o.operationId, tags: o.tags, summary: o.summary, description: o.description,
  parametros: o.parameters ?? [],
  respostas: Object.entries(o.responses).map(([status, r]) =>
    [status, r.description, (r.content?.["application/json"].schema as Esquema | undefined)?.$ref]),
});

@Module({
  controllers: [AdminController],
  providers: [{ provide: EmpresaService, useValue: {} }, { provide: AdminService, useValue: {} }],
})
class AdminOpenApiModule {}

test("GET /admin/{custos,uso,saude} e seus schemas conferem com docs/api/openapi.json", async () => {
  const app = await NestFactory.create(AdminOpenApiModule, { logger: false, abortOnError: false });
  const gerado = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth(
    { type: "http", scheme: "bearer" }, "HTTPBearer").build()) as unknown as Documento;
  await app.close();
  const contrato = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;

  assert.deepEqual(Object.keys(gerado.paths), ["/admin/custos", "/admin/uso", "/admin/saude"]);
  for (const caminho of Object.keys(gerado.paths)) {
    assert.ok(contrato.paths[caminho]?.get, `GET ${caminho} ausente do contrato`);
    assert.deepEqual(resumoDaOperacao(gerado.paths[caminho].get), resumoDaOperacao(contrato.paths[caminho].get), caminho);
    assert.deepEqual(Object.keys(gerado.paths[caminho].get.responses), ["200", "401", "403", "503"]);
  }
  for (const nome of COMPONENTES) {
    assert.ok(contrato.components.schemas[nome], `${nome} ausente do contrato`);
    assert.deepEqual(gerado.components.schemas[nome], contrato.components.schemas[nome], nome);
  }
});
