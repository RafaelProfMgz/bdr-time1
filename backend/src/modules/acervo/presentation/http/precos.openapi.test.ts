import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { FornecedoresService } from "../../application/fornecedores.service";
import { PrecosService } from "../../application/precos.service";
import { FornecedoresController } from "./fornecedores.controller";
import { PrecosController } from "./precos.controller";

type Esquema = Record<string, unknown>;
type Operacao = {
  operationId: string; tags: string[]; security?: unknown; "x-permissao"?: string; summary?: string; description?: string;
  parameters?: { in: string; name: string; required?: boolean; schema?: Esquema }[];
  requestBody?: { required?: boolean; content: Record<string, { schema: Esquema }> };
  responses: Record<string, { description?: string; content?: Record<string, { schema: Esquema }> }>;
};
type Documento = { paths: Record<string, Record<string, Operacao>>; components: { schemas: Record<string, Esquema> } };

const OPERACOES: [string, string][] = [
  ["/precos", "get"], ["/precos/{preco_id}", "get"], ["/precos/{preco_id}/revisao", "post"],
  ["/fornecedores", "get"], ["/fornecedores", "post"], ["/fornecedores/{fornecedor_id}", "get"],
];
const COMPONENTES = [
  "PaginaPrecos", "PrecoReferencia", "PrecoDetalhe", "CelulaOrigem", "RevisaoRegistrada", "Origem", "OrigemDaImportacao", "FornecedorResumo",
  "FornecedorDetalhe", "PrecoFornecedor", "NovoFornecedor", "RevisaoPreco", "CorrecaoPreco",
];

function lerSemPerda(texto: string): Documento {
  const reviver = (_: string, valor: unknown, contexto?: { source?: string }) =>
    typeof valor === "number" && !Number.isSafeInteger(valor) && /^-?\d+$/.test(contexto?.source ?? "")
      ? BigInt(contexto!.source!) : valor;
  return JSON.parse(texto, reviver as Parameters<typeof JSON.parse>[1]) as Documento;
}

const NOMES = ["type", "format", "enum", "minimum", "maximum", "exclusiveMaximum", "minLength", "maxLength", "pattern"] as const;

function canonico(esquema: Esquema = {}): Esquema {
  const saida: Esquema = {};
  const { anyOf, oneOf, allOf, $ref, nullable, ...resto } = esquema as Esquema & {
    anyOf?: Esquema[]; oneOf?: Esquema[]; allOf?: Esquema[]; $ref?: string; nullable?: boolean;
  };
  let aceitaNulo = nullable === true;
  if ($ref) saida.ref = $ref.split("/").pop();
  const alternativas = [...(anyOf ?? []), ...(oneOf ?? [])].filter(({ type }) => type !== "null" || ((aceitaNulo = true), false));
  if (allOf?.length === 1) Object.assign(saida, canonico(allOf[0]));
  if (alternativas.length === 1) Object.assign(saida, canonico(alternativas[0]));
  else if (alternativas.length > 1) saida.alternativas = alternativas.map((a) => JSON.stringify(canonico(a))).sort();
  for (const nome of NOMES) {
    const valor = (resto as Esquema)[nome];
    if (valor === undefined) continue;
    saida[nome] = nome === "exclusiveMaximum" ? Number(valor) : valor;
  }
  if (saida.type === "integer" && resto.exclusiveMinimum === 0) saida.minimum = 1;
  if (resto.items) saida.items = canonico(resto.items as Esquema);
  if (resto.additionalProperties !== undefined) saida.additionalProperties = resto.additionalProperties;
  if (resto.properties) {
    saida.properties = Object.fromEntries(Object.entries(resto.properties as Record<string, Esquema>)
      .sort(([a], [b]) => a.localeCompare(b)).map(([nome, valor]) => [nome, canonico(valor)]));
  }
  if (resto.required) saida.required = [...(resto.required as string[])].sort();
  if (saida.ref) delete saida.type;
  if (aceitaNulo) saida.nullable = true;
  return saida;
}

const semNulo = ({ nullable: _nulo, ...resto }: Esquema) => (void _nulo, resto);

const conteudo = (corpo?: { content?: Record<string, { schema: Esquema }> }) =>
  corpo?.content ? canonico(corpo.content["application/json"].schema) : undefined;

function resumo(operacao: Operacao) {
  return {
    operationId: operacao.operationId, tags: operacao.tags, security: operacao.security, permissao: operacao["x-permissao"],
    summary: operacao.summary, description: operacao.description,
    parametros: (operacao.parameters ?? []).map(({ in: onde, name, required, schema }) =>
      ({ onde, name, required: Boolean(required), schema: semNulo(canonico(schema)) })),
    corpo: operacao.requestBody ? { required: operacao.requestBody.required, schema: conteudo(operacao.requestBody) } : undefined,
    respostas: Object.entries(operacao.responses).map(([status, resposta]) =>
      [status, resposta.description, status === "200" || status === "201" || status === "422" ? conteudo(resposta) : undefined]),
  };
}

@Module({
  controllers: [PrecosController, FornecedoresController],
  providers: [
    { provide: EmpresaService, useValue: {} },
    { provide: PrecosService, useValue: {} },
    { provide: FornecedoresService, useValue: {} },
  ],
})
class PrecosOpenApiModule {}

async function gerar() {
  const app = await NestFactory.create(PrecosOpenApiModule, { logger: false, abortOnError: false });
  const texto = JSON.stringify(SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth(
    { type: "http", scheme: "bearer" }, "HTTPBearer").build()));
  await app.close();
  return lerSemPerda(texto);
}

test("OpenAPI das 6 operações de preços e fornecedores confere com o legado", async () => {
  const gerado = await gerar();
  const legado = lerSemPerda(readFileSync("../docs/api/openapi.json", "utf8"));
  assert.deepEqual(Object.keys(gerado.paths).sort(), [...new Set(OPERACOES.map(([rota]) => rota))].sort());
  for (const [rota, metodo] of OPERACOES) {
    assert.deepEqual(resumo(gerado.paths[rota][metodo]), resumo(legado.paths[rota][metodo]), `${metodo.toUpperCase()} ${rota}`);
  }
});

test("schemas de entrada e saída das 6 operações conferem com o legado", async () => {
  const gerado = await gerar();
  const legado = lerSemPerda(readFileSync("../docs/api/openapi.json", "utf8"));
  for (const nome of COMPONENTES) {
    assert.ok(gerado.components.schemas[nome], `${nome} ausente`);
    assert.deepEqual(canonico(gerado.components.schemas[nome]), canonico(legado.components.schemas[nome]), nome);
  }
  assert.equal(gerado.components.schemas.CelulaOrigem.description, legado.components.schemas.CelulaOrigem.description);
  assert.equal(gerado.components.schemas.RevisaoPreco.description, legado.components.schemas.RevisaoPreco.description);
});

test("preco_id aceita até 9223372036854775807 sem arredondar", async () => {
  const app = await NestFactory.create(PrecosOpenApiModule, { logger: false, abortOnError: false });
  const texto = JSON.stringify(SwaggerModule.createDocument(app, new DocumentBuilder().build()));
  await app.close();
  assert.match(texto, /"maximum":9223372036854775807\b/);
  assert.doesNotMatch(texto, /9223372036854776000/);
});
