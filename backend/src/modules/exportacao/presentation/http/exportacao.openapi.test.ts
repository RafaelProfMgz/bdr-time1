import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { registrarSchemasPadrao } from "../../../../infra/http/openapi";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { ExportacaoService } from "../../application/exportacao.service";
import { ExportacaoController } from "./exportacao.controller";

type Operacao = { operationId: string; tags: string[]; "x-permissao": string; summary: string; description: string; responses: Record<string, unknown> };
type Documento = {
  paths: Record<string, { post?: Operacao }>;
  components: { schemas: Record<string, { required?: string[]; properties: Record<string, unknown> }> };
};

@Module({
  controllers: [ExportacaoController],
  providers: [{ provide: EmpresaService, useValue: {} }, { provide: ExportacaoService, useValue: {} }],
})
class ExportacaoOpenApiModule {}

test("a rota de exportação e seus esquemas estão no contrato versionado", async () => {
  const app = await NestFactory.create(ExportacaoOpenApiModule, { logger: false, abortOnError: false });
  const gerado = JSON.parse(JSON.stringify(registrarSchemasPadrao(SwaggerModule.createDocument(app, new DocumentBuilder()
    .addBearerAuth({ type: "http", scheme: "bearer" }, "HTTPBearer").build())))) as Documento;
  await app.close();
  const contrato = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;
  const rota = "/exportacao/referencias";
  const resumo = ({ operationId, tags, "x-permissao": permissao, summary, description, responses }: Operacao) =>
    ({ operationId, tags, permissao, summary, description, status: Object.keys(responses).sort() });
  assert.deepEqual(resumo(gerado.paths[rota].post!), resumo(contrato.paths[rota].post!));
  for (const nome of ["ExportarReferencias", "ItemParaExportar"]) {
    assert.deepEqual(Object.keys(gerado.components.schemas[nome].properties).sort(), Object.keys(contrato.components.schemas[nome].properties).sort(), nome);
    assert.deepEqual(gerado.components.schemas[nome].required, contrato.components.schemas[nome].required, nome);
  }
});
