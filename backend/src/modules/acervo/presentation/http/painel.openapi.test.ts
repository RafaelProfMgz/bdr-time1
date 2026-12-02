import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { PainelService } from "../../application/painel.service";
import { PainelController } from "./painel.controller";

type Esquema = Record<string, unknown>;
type Operacao = {
  operationId: string; tags: string[]; "x-permissao"?: string; summary?: string; description?: string;
  parameters?: { in: string; name: string }[];
  responses: Record<string, { description?: string; content?: Record<string, { schema: Esquema }> }>;
};
type Documento = { paths: Record<string, Record<string, Operacao>>; components: { schemas: Record<string, Esquema> } };

const COMPONENTES = [
  "Painel", "CoberturaDeCampo", "ConsistenciaDeUnidades", "AcessoAFonte", "SituacaoDaRevisao", "MetricaDeBaseline", "BaselineDoPainel",
];

const anulavel = (esquema: Esquema) => esquema.nullable === true
  || ((esquema.anyOf as Esquema[] | undefined) ?? []).some((a) => a.type === "null");

const tipo = (esquema: Esquema): unknown => esquema.type
  ?? ((esquema.anyOf as Esquema[] | undefined) ?? []).find((a) => a.type !== "null")?.type;

const referencia = (esquema: Esquema): unknown => esquema.$ref ?? (esquema.allOf as Esquema[] | undefined)?.[0]?.$ref
  ?? (esquema.items as Esquema | undefined)?.$ref;

function resumoDoComponente(esquema: Esquema) {
  const propriedades = (esquema.properties ?? {}) as Record<string, Esquema>;
  return {
    required: [...((esquema.required as string[] | undefined) ?? [])].sort(),
    propriedades: Object.fromEntries(Object.entries(propriedades).sort(([a], [b]) => a.localeCompare(b))
      .map(([nome, valor]) => [nome, [tipo(valor), anulavel(valor), referencia(valor), valor.enum, valor.description]])),
  };
}

const resumoDaOperacao = (o: Operacao) => ({
  operationId: o.operationId, tags: o.tags, permissao: o["x-permissao"], summary: o.summary, description: o.description,
  parametros: (o.parameters ?? []).map(({ in: onde, name }) => [onde, name]),
  respostas: Object.entries(o.responses).map(([status, r]) =>
    [status, r.description, (r.content?.["application/json"].schema as Esquema | undefined)?.$ref]),
});

@Module({
  controllers: [PainelController],
  providers: [{ provide: EmpresaService, useValue: {} }, { provide: PainelService, useValue: {} }],
})
class PainelOpenApiModule {}

async function gerar() {
  const app = await NestFactory.create(PainelOpenApiModule, { logger: false, abortOnError: false });
  const documento = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth(
    { type: "http", scheme: "bearer" }, "HTTPBearer").build()) as unknown as Documento;
  await app.close();
  return documento;
}

test("GET /painel e seus schemas conferem com docs/api/openapi.json", async () => {
  const gerado = await gerar();
  const contrato = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;
  assert.deepEqual(Object.keys(gerado.paths), ["/painel"]);
  assert.ok(contrato.paths["/painel"]?.get, "GET /painel ausente do contrato");
  assert.deepEqual(resumoDaOperacao(gerado.paths["/painel"].get), resumoDaOperacao(contrato.paths["/painel"].get));
  assert.equal(gerado.paths["/painel"].get["x-permissao"], "obra:ver");
  for (const nome of COMPONENTES) {
    assert.ok(contrato.components.schemas[nome], `${nome} ausente do contrato`);
    assert.deepEqual(resumoDoComponente(gerado.components.schemas[nome]), resumoDoComponente(contrato.components.schemas[nome]), nome);
  }
});
