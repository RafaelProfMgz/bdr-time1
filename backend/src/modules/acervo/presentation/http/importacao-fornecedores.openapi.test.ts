import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../../empresa/infra/acesso-postgres";
import { ImportacaoFornecedoresService } from "../../application/importacao-fornecedores.service";
import { ImportacaoFornecedoresController } from "./importacao-fornecedores.controller";

type Operacao = { "x-permissao"?: string; responses: Record<string, unknown> };
type Documento = { paths: Record<string, Record<string, Operacao>>; components: { schemas: Record<string, unknown> } };

const OPERACOES: [string, string, string[]][] = [
  ["/fornecedores/importacoes/modelo", "get", ["200", "400", "401", "403", "422", "503"]],
  ["/fornecedores/importacoes/leitura", "post", ["200", "400", "401", "403", "422", "503"]],
  ["/fornecedores/importacoes", "post", ["200", "201", "400", "401", "403", "422", "503"]],
  ["/fornecedores/importacoes/{lote_id}", "get", ["200", "400", "401", "403", "404", "422", "503"]],
  ["/fornecedores/importacoes/{lote_id}/linhas/{numero}", "patch", ["200", "400", "401", "403", "404", "409", "422", "503"]],
  ["/fornecedores/importacoes/{lote_id}/confirmar", "post", ["200", "400", "401", "403", "404", "409", "422", "503"]],
];
const COMPONENTES = [
  "CabecalhoDaPlanilha", "LinhaDaAmostra", "MapeamentoDeFornecedores", "CampoDaImportacao", "LeituraDePlanilha", "ResultadoDaImportacao",
  "ContagensDaImportacao", "TextosDoFornecedorNaPlanilha", "FornecedorDaPlanilha", "MensagemDaImportacao", "FornecedorJaCadastrado",
  "LinhaDaImportacaoDeFornecedores", "ImportacaoDeFornecedores", "ValoresEditados", "EdicaoDaLinha",
];

@Module({
  controllers: [ImportacaoFornecedoresController],
  providers: [
    { provide: EmpresaService, useValue: {} }, { provide: AcessoPostgres, useValue: {} }, { provide: ImportacaoFornecedoresService, useValue: {} },
  ],
})
class ImportacaoOpenApiModule {}

async function gerar() {
  const app = await NestFactory.create(ImportacaoOpenApiModule, { logger: false, abortOnError: false });
  const documento = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth(
    { type: "http", scheme: "bearer" }, "HTTPBearer").build()) as unknown as Documento;
  await app.close();
  return JSON.parse(JSON.stringify(documento)) as Documento;
}

const contrato = () => JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;

test("as 6 operações da importação de fornecedores conferem com docs/api/openapi.json e exigem fornecedor:gerenciar", async () => {
  const gerado = await gerar();
  const versionado = contrato();
  assert.deepEqual(Object.keys(gerado.paths).sort(), OPERACOES.map(([rota]) => rota).sort());
  for (const [rota, metodo, status] of OPERACOES) {
    const operacao = gerado.paths[rota][metodo];
    assert.equal(operacao["x-permissao"], "fornecedor:gerenciar", rota);
    assert.deepEqual(Object.keys(operacao.responses).sort(), status, `${metodo.toUpperCase()} ${rota}`);
    assert.deepEqual(operacao, versionado.paths[rota]?.[metodo], `${metodo.toUpperCase()} ${rota} difere do contrato`);
  }
});

test("schemas da importação de fornecedores conferem com docs/api/openapi.json", async () => {
  const gerado = await gerar();
  const versionado = contrato();
  for (const nome of COMPONENTES) assert.deepEqual(gerado.components.schemas[nome], versionado.components.schemas[nome], nome);
});
