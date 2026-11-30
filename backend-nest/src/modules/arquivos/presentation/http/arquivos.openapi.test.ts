import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { registrarSchemasPadrao } from "../../../../infra/http/openapi";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { ArquivosService } from "../../application/arquivos.service";
import { ArquivosController } from "./arquivos.controller";

type Esquema = Record<string, unknown>;
type Parametro = { in: string; name: string; required?: boolean; description?: string; schema?: Esquema };
type Operacao = {
  operationId: string; tags: string[]; security?: unknown; "x-permissao"?: string; summary?: string; description?: string;
  parameters?: Parametro[]; requestBody?: { required?: boolean; content: Record<string, { schema: Esquema }> };
  responses: Record<string, { description?: string; content?: Record<string, { schema?: Esquema }> }>;
};
type Documento = { paths: Record<string, Record<string, Operacao>>; components: { schemas: Record<string, Esquema> } };

const ROTAS = [
  ["/arquivos", "get"], ["/arquivos", "post"],
  ["/arquivos/{documento_id}/confirmar", "post"], ["/arquivos/{documento_id}/url", "get"],
] as const;
const ESQUEMAS = ["Arquivo", "ArquivoCriado", "NovoArquivo", "UrlArquivo"];

@Module({
  controllers: [ArquivosController],
  providers: [{ provide: EmpresaService, useValue: {} }, { provide: ArquivosService, useValue: {} }],
})
class ArquivosOpenApiModule {}

async function gerar() {
  const app = await NestFactory.create(ArquivosOpenApiModule, { logger: false, abortOnError: false });
  const documento = JSON.parse(JSON.stringify(registrarSchemasPadrao(SwaggerModule.createDocument(app, new DocumentBuilder()
    .addBearerAuth({ type: "http", scheme: "bearer" }, "HTTPBearer").build())))) as Documento;
  await app.close();
  return documento;
}

const legado = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;
const respostas = (operacao: Operacao) => Object.entries(operacao.responses).map(([status, { description }]) => [status, description]);

test("as 4 operações têm id, permissão, texto, parâmetros e respostas do legado", async () => {
  const gerado = await gerar();
  assert.deepEqual(Object.keys(gerado.paths).sort(), [...new Set(ROTAS.map(([rota]) => rota))].sort());
  for (const [rota, metodo] of ROTAS) {
    const esperado = legado.paths[rota][metodo];
    const atual = gerado.paths[rota][metodo];
    const resumo = (operacao: Operacao) => ({
      operationId: operacao.operationId, tags: operacao.tags, security: operacao.security, permissao: operacao["x-permissao"],
      summary: operacao.summary, description: operacao.description, respostas: respostas(operacao),
    });
    assert.deepEqual(resumo(atual), resumo(esperado), `${metodo} ${rota}`);
    const semEmpresa = ({ name }: Parametro) => name !== "x-empresa-id";
    const semTitulo = ({ schema, ...resto }: Parametro) => {
      const { title: _titulo, ...sem } = (schema ?? {}) as Esquema;
      void _titulo;
      return { ...resto, schema: sem };
    };
    assert.deepEqual(atual.parameters!.filter(semEmpresa).map(semTitulo).map(normalizar), esperado.parameters!.filter(semEmpresa).map(semTitulo).map(normalizar), `parâmetros de ${rota}`);
    const cabecalho = (operacao: Operacao) => operacao.parameters!.filter((p) => p.name === "x-empresa-id").map(({ in: onde, required }) => [onde, Boolean(required)]);
    assert.deepEqual(cabecalho(atual), cabecalho(esperado));
    assert.equal(Boolean(atual.requestBody?.required), Boolean(esperado.requestBody?.required));
  }
});

function normalizar(parametro: { schema?: Esquema }) {
  const { exclusiveMinimum, ...schema } = (parametro.schema ?? {}) as Esquema & { exclusiveMinimum?: number };
  return { ...parametro, schema: exclusiveMinimum === 0 ? { ...schema, minimum: 1 } : schema };
}

test("os esquemas têm as mesmas propriedades, obrigatoriedade, tipos e limites do legado", async () => {
  const gerado = await gerar();
  const base = (esquema: Esquema) => {
    const { anyOf, title: _titulo, ...resto } = esquema as { anyOf?: Esquema[]; title?: string } & Esquema;
    void _titulo;
    const sem = anyOf ? anyOf.find((s) => s.type !== "null") ?? {} : resto;
    const { nullable: _anulavel, ...limpo } = sem as Esquema;
    void _anulavel;
    const { exclusiveMinimum, ...final } = limpo as Esquema & { exclusiveMinimum?: number };
    return { ...final, ...(exclusiveMinimum === 0 && { minimum: 1 }), nulo: Boolean(anyOf) || sem.nullable === true || esquema.nullable === true };
  };
  for (const nome of ESQUEMAS) {
    const esperado = legado.components.schemas[nome] as { properties: Record<string, Esquema>; required?: string[] };
    const atual = gerado.components.schemas[nome] as { properties: Record<string, Esquema>; required?: string[] };
    assert.deepEqual(Object.keys(atual.properties).sort(), Object.keys(esperado.properties).sort(), nome);
    assert.deepEqual([...(atual.required ?? [])].sort(), [...(esperado.required ?? [])].sort(), nome);
    for (const [campo, esquema] of Object.entries(esperado.properties)) {
      const { maximum: maximoEsperado, ...esperadoSem } = base(esquema) as Esquema;
      const { maximum: maximoAtual, ...atualSem } = base(atual.properties[campo]) as Esquema;
      assert.deepEqual(atualSem, esperadoSem, `${nome}.${campo}`);
      assert.equal(Number(maximoAtual), Number(maximoEsperado), `${nome}.${campo} maximum`);
    }
  }
  const lista = gerado.paths["/arquivos"].get.responses["200"].content!["application/json"].schema!;
  assert.deepEqual(lista, { type: "array", items: { $ref: "#/components/schemas/Arquivo" } });
});
