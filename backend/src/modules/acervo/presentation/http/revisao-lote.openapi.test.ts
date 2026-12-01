import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { RevisaoLoteService } from "../../application/revisao-lote.service";
import { RevisaoLoteController } from "./revisao-lote.controller";

type Esquema = Record<string, unknown>;
type Operacao = {
  operationId: string; tags: string[]; "x-permissao"?: string; summary?: string; description?: string;
  parameters?: { in: string; name: string; required?: boolean; schema?: Esquema }[];
  requestBody?: { required?: boolean; content: Record<string, { schema: Esquema }> };
  responses: Record<string, { description?: string; content?: Record<string, { schema: Esquema }> }>;
};
type Documento = { paths: Record<string, Record<string, Operacao>>; components: { schemas: Record<string, Esquema> } };

const OPERACOES: [string, string][] = [
  ["/revisao/abas", "get"],
  ["/revisao/documentos/{documento_id}/abas/{aba}", "get"],
  ["/revisao/documentos/{documento_id}/abas/{aba}/aprovacao", "post"],
];
const COMPONENTES = ["ResumoAba", "PaginaAbas", "LinhaDaAba", "DetalheDaAba", "AprovacaoEmLote", "AprovacaoDaAba"];

const semNulo = (esquema: Esquema = {}): Esquema => {
  const { anyOf, nullable: _nulo, ...resto } = esquema as Esquema & { anyOf?: Esquema[]; nullable?: boolean };
  void _nulo;
  const alternativas = (anyOf ?? []).filter(({ type }) => type !== "null");
  return alternativas.length === 1 ? { ...resto, ...semNulo(alternativas[0]) } : resto;
};

const resumoDoEsquema = (esquema: Esquema = {}): Esquema => {
  const { type, enum: valores, minimum, maximum, minLength, maxLength, $ref, items, default: padrao } = semNulo(esquema);
  const anulavel = esquema.nullable === true || ((esquema.anyOf as Esquema[] | undefined) ?? []).some((a) => a.type === "null");
  return {
    type, enum: valores, minimum, maximum, minLength, maxLength, $ref, padrao, anulavel,
    items: items ? resumoDoEsquema(items as Esquema) : undefined,
  };
};

function resumoDaOperacao(operacao: Operacao) {
  const corpo = operacao.requestBody?.content["application/json"].schema as Esquema | undefined;
  return {
    operationId: operacao.operationId, tags: operacao.tags, permissao: operacao["x-permissao"],
    summary: operacao.summary, description: operacao.description,
    parametros: (operacao.parameters ?? []).map(({ in: onde, name, required, schema }) =>
      [onde, name, Boolean(required), resumoDoEsquema(schema)]),
    corpo: corpo?.$ref,
    respostas: Object.entries(operacao.responses).map(([status, resposta]) =>
      [status, resposta.description, (resposta.content?.["application/json"].schema as Esquema | undefined)?.$ref]),
  };
}

function resumoDoComponente(esquema: Esquema) {
  const propriedades = (esquema.properties ?? {}) as Record<string, Esquema>;
  return {
    description: esquema.description,
    required: [...((esquema.required as string[] | undefined) ?? [])].sort(),
    propriedades: Object.fromEntries(Object.entries(propriedades).sort(([a], [b]) => a.localeCompare(b))
      .map(([nome, valor]) => [nome, resumoDoEsquema(valor)])),
  };
}

@Module({
  controllers: [RevisaoLoteController],
  providers: [{ provide: EmpresaService, useValue: {} }, { provide: RevisaoLoteService, useValue: {} }],
})
class RevisaoLoteOpenApiModule {}

async function gerar() {
  const app = await NestFactory.create(RevisaoLoteOpenApiModule, { logger: false, abortOnError: false });
  const documento = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth(
    { type: "http", scheme: "bearer" }, "HTTPBearer").build()) as unknown as Documento;
  await app.close();
  return documento;
}

test("OpenAPI das 3 operações da revisão em lote confere com docs/api/openapi.json", async () => {
  const gerado = await gerar();
  const contrato = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;
  assert.deepEqual(Object.keys(gerado.paths).sort(), OPERACOES.map(([rota]) => rota).sort());
  for (const [rota, metodo] of OPERACOES) {
    assert.ok(contrato.paths[rota]?.[metodo], `${metodo.toUpperCase()} ${rota} ausente do contrato`);
    assert.deepEqual(resumoDaOperacao(gerado.paths[rota][metodo]), resumoDaOperacao(contrato.paths[rota][metodo]), `${metodo.toUpperCase()} ${rota}`);
  }
});

test("schemas da revisão em lote conferem com docs/api/openapi.json", async () => {
  const gerado = await gerar();
  const contrato = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;
  for (const nome of COMPONENTES) {
    assert.ok(contrato.components.schemas[nome], `${nome} ausente do contrato`);
    assert.deepEqual(resumoDoComponente(gerado.components.schemas[nome]), resumoDoComponente(contrato.components.schemas[nome]), nome);
  }
});

test("a aprovação em lote exige a permissão de gerenciar insumos e documenta 403, 404 e 422", async () => {
  const gerado = await gerar();
  const aprovacao = gerado.paths["/revisao/documentos/{documento_id}/abas/{aba}/aprovacao"].post;
  assert.equal(aprovacao["x-permissao"], "insumo:gerenciar");
  assert.deepEqual(Object.keys(aprovacao.responses).sort(), ["200", "400", "401", "403", "404", "422", "503"]);
});
