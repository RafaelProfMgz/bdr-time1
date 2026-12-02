import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { Module, UnprocessableEntityException, type INestApplication } from "@nestjs/common";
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

function lerSemPerda(texto: string): Documento {
  const reviver = (_: string, valor: unknown, contexto?: { source?: string }) =>
    typeof valor === "number" && !Number.isSafeInteger(valor) && /^-?\d+$/.test(contexto?.source ?? "")
      ? BigInt(contexto!.source!) : valor;
  return JSON.parse(texto, reviver as Parameters<typeof JSON.parse>[1]) as Documento;
}

async function openapiPublicado(app: INestApplication) {
  SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app,
    new DocumentBuilder().addBearerAuth({ type: "http", scheme: "bearer" }, "HTTPBearer").build()),
  { jsonDocumentUrl: "openapi.json", raw: ["json"] });
  await app.listen(0, "127.0.0.1");
  const { port } = app.getHttpServer().address() as AddressInfo;
  const resposta = await fetch(`http://127.0.0.1:${port}/openapi.json`);
  assert.equal(resposta.status, 200);
  return resposta.text();
}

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
  const bruto = await openapiPublicado(app);
  const gerado = lerSemPerda(bruto);
  const textoLegado = readFileSync("../docs/api/openapi.json", "utf8");
  const legado = lerSemPerda(textoLegado);

  assert.deepEqual(Object.keys(gerado.paths).sort(), [...ROTAS].sort());
  for (const rota of ROTAS) {
    const esperado = legado.paths[rota].get!;
    const atual = gerado.paths[rota].get!;
    assert.deepEqual(resumo(atual), resumo(esperado), `GET ${rota}`);
  }
  assert.match(bruto, /"maximum":9223372036854775807\b/);
  assert.doesNotMatch(bruto, /9223372036854776000/);
  assert.match(textoLegado, /"maximum":\s*9223372036854775807\b/);
});

test("lerSemPerda distingue 9223372036854775807 de 9223372036854776000", () => {
  const exato = lerSemPerda('{"paths":{"a":{"maximum":9223372036854775807}}}');
  const arredondado = lerSemPerda('{"paths":{"a":{"maximum":9223372036854776000}}}');
  assert.notDeepEqual(exato, arredondado);
  assert.equal((exato.paths.a as unknown as { maximum: bigint }).maximum, 9223372036854775807n);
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

test("armazem_id aceita até 9223372036854775807 e recusa 9223372036854775808 com o 422 do legado", async () => {
  const consultas: unknown[] = [];
  const controller = new HistoricoController({ consultar: async (_a: unknown, _e: unknown, q: unknown) => { consultas.push(q); return {}; } } as unknown as AcervoService);
  const ator = {} as never;

  await controller.armazem(ator, undefined, "9223372036854775807");
  assert.deepEqual(consultas, [{ tipo: "armazem", id: "9223372036854775807" }]);

  await assert.rejects(() => Promise.resolve().then(() => controller.armazem(ator, undefined, "9223372036854775808")), (erro) => {
    assert.ok(erro instanceof UnprocessableEntityException);
    assert.equal(erro.getStatus(), 422);
    assert.equal(JSON.stringify(erro.getResponse()),
      '{"detail":[{"type":"less_than_equal","loc":["path","armazem_id"],'
      + '"msg":"Input should be less than or equal to 9223372036854775807","input":"9223372036854775808",'
      + '"ctx":{"le":9223372036854775807}}]}');
    return true;
  });
  assert.equal(consultas.length, 1);
});
