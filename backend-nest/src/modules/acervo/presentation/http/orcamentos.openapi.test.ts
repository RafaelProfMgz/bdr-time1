import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { OrcamentosService } from "../../application/orcamentos.service";
import { OrcamentosController } from "./orcamentos.controller";

type Operacao = {
  operationId: string; tags: string[]; summary: string; description: string; "x-permissao": string;
  parameters: { in: string; name: string; required: boolean }[];
  requestBody?: { required?: boolean; content: Record<string, { schema: { $ref: string } }> };
  responses: Record<string, { description: string; content?: unknown }>;
};
type Documento = { paths: Record<string, Record<string, Operacao>> };

const OPERACOES: [string, string, string][] = [
  ["/orcamentos", "post", "OrcamentoNovo"],
  ["/orcamentos/{orcamento_id}", "patch", "OrcamentoEdicao"],
  ["/orcamentos/{orcamento_id}/itens", "post", "ItemManual"],
  ["/orcamentos/{orcamento_id}/itens/{item_id}", "patch", "ItemEdicao"],
  ["/orcamentos/{orcamento_id}/itens/{item_id}", "delete", ""],
];

@Module({
  controllers: [OrcamentosController],
  providers: [{ provide: EmpresaService, useValue: {} }, { provide: OrcamentosService, useValue: {} }],
})
class OrcamentosOpenApiModule {}

async function gerar() {
  const app = await NestFactory.create(OrcamentosOpenApiModule, { logger: false, abortOnError: false });
  const texto = JSON.stringify(SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth(
    { type: "http", scheme: "bearer" }, "HTTPBearer").build()));
  await app.close();
  return JSON.parse(texto) as Documento;
}

test("as 5 escritas de orçamento têm o id, o resumo, a permissão e as respostas do contrato", async () => {
  const gerado = await gerar();
  const legado = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;
  for (const [rota, metodo, corpo] of OPERACOES) {
    const atual = gerado.paths[rota][metodo];
    const esperado = legado.paths[rota][metodo];
    assert.equal(atual.operationId, esperado.operationId);
    assert.equal(atual.summary, esperado.summary);
    assert.equal(atual.description, esperado.description);
    assert.equal(atual["x-permissao"], "orcamento:criar");
    assert.deepEqual(atual.tags, esperado.tags);
    assert.deepEqual(Object.keys(atual.responses).sort(), Object.keys(esperado.responses).sort(), `${metodo} ${rota}`);
    assert.deepEqual(Object.entries(atual.responses).map(([status, { description }]) => [status, description]),
      Object.entries(esperado.responses).map(([status, { description }]) => [status, description]));
    assert.equal(atual.parameters.some(({ in: onde, name, required }) => onde === "header" && name === "x-empresa-id" && !required), true);
    assert.deepEqual(atual.parameters.filter(({ in: onde }) => onde === "path").map(({ name }) => name),
      esperado.parameters.filter(({ in: onde }) => onde === "path").map(({ name }) => name));
    assert.equal(atual.requestBody?.content["application/json"].schema.$ref, corpo ? `#/components/schemas/${corpo}` : undefined);
    assert.deepEqual(atual.responses["422"], esperado.responses["422"]);
  }
});

test("a remoção de item responde 204 sem corpo declarado", async () => {
  const gerado = await gerar();
  const remocao = gerado.paths["/orcamentos/{orcamento_id}/itens/{item_id}"].delete;
  assert.deepEqual(remocao.responses["204"], { description: "Successful Response" });
});
