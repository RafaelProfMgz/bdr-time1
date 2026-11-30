import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { AcervoService } from "../../application/acervo.service";
import { AcervoController } from "./acervo.controller";
import { HistoricoController } from "./historico.controller";

type Esquema = Record<string, unknown>;
type Parametro = { in: string; name: string; required?: boolean; schema?: Esquema };
type Operacao = {
  operationId: string; tags: string[]; security?: unknown; "x-permissao"?: string; summary?: string; description?: string;
  parameters?: Parametro[]; responses: Record<string, { description?: string }>;
};
type Documento = { paths: Record<string, { get?: Operacao }> };

const ROTAS = [
  "/armazens", "/armazens/{armazem_id}", "/obras", "/obras/{obra_id}", "/obras/{obra_id}/historico",
  "/obras/{obra_id}/orcamento", "/obras/{obra_id}/propostas", "/obras/{obra_id}/quantitativos", "/orcamentos",
  "/orcamentos/{orcamento_id}", "/propostas", "/referencias", "/referencias/{obra_id}",
];

function normalizar(esquema: Esquema = {}) {
  const { anyOf, ...base } = esquema as { anyOf?: Esquema[] } & Esquema;
  let resto: Esquema = base;
  const opcoes = (anyOf ?? []).filter(({ type }) => type !== "null");
  if (opcoes.length === 1) resto = { ...resto, ...opcoes[0] };
  if (resto.type === "integer" && resto.exclusiveMinimum === 0) resto = { ...resto, exclusiveMinimum: undefined, minimum: 1 };
  const saida: Esquema = {};
  for (const chave of ["type", "format", "default", "minimum", "maximum", "enum", "maxLength"]) {
    if (resto[chave] !== undefined) saida[chave] = resto[chave];
  }
  return saida;
}

function resumo(operacao: Operacao) {
  const parametros = (operacao.parameters ?? []).map(({ in: onde, name, required, schema }) =>
    ({ onde, name, required: Boolean(required), schema: normalizar(schema) }));
  return {
    operationId: operacao.operationId,
    tags: operacao.tags,
    security: operacao.security,
    permissao: operacao["x-permissao"],
    summary: operacao.summary,
    description: operacao.description,
    parametros,
    respostas: Object.entries(operacao.responses).map(([status, { description }]) => [status, description]),
  };
}

@Module({
  controllers: [AcervoController, HistoricoController],
  providers: [{ provide: EmpresaService, useValue: {} }, { provide: AcervoService, useValue: {} }],
})
class AcervoOpenApiModule {}

test("OpenAPI das 13 rotas de acervo confere com o legado", async (t) => {
  const app = await NestFactory.create(AcervoOpenApiModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  const gerado = JSON.parse(JSON.stringify(SwaggerModule.createDocument(app,
    new DocumentBuilder().addBearerAuth({ type: "http", scheme: "bearer" }, "HTTPBearer").build()))) as Documento;
  const legado = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;

  assert.deepEqual(Object.keys(gerado.paths).sort(), [...ROTAS].sort());
  for (const rota of ROTAS) {
    const esperado = legado.paths[rota].get!;
    const atual = gerado.paths[rota].get!;
    assert.deepEqual(resumo(atual), resumo(esperado), `GET ${rota}`);
  }
});

test("cada rota tem uma única tag e o parâmetro fonte tem o enum e o padrão do legado", async (t) => {
  const app = await NestFactory.create(AcervoOpenApiModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  const gerado = JSON.parse(JSON.stringify(SwaggerModule.createDocument(app, new DocumentBuilder().build()))) as Documento;
  for (const rota of ROTAS) {
    assert.equal(gerado.paths[rota].get!.tags.length, 1, `GET ${rota}`);
  }
  const fonte = gerado.paths["/obras/{obra_id}/orcamento"].get!.parameters!.find(({ name }) => name === "fonte");
  assert.deepEqual(fonte?.schema, { type: "string", default: "orcamento", enum: ["orcamento", "mc_total", "custo_sienge"] });
  assert.equal(fonte?.required, false);
});
