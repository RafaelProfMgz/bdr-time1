import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../../empresa/infra/acesso-postgres";
import { ImportacaoPrecosService } from "../../application/importacao-precos.service";
import { ImportacaoPrecosController } from "./importacao-precos.controller";

type Operacao = { "x-permissao"?: string; description?: string; responses: Record<string, unknown> };
type Documento = { paths: Record<string, Record<string, Operacao>>; components: { schemas: Record<string, unknown> } };

const OPERACOES: [string, string, string[]][] = [
  ["/precos/importacoes/modelo", "get", ["200", "400", "401", "403", "422", "503"]],
  ["/precos/importacoes/leitura", "post", ["200", "400", "401", "403", "422", "503"]],
  ["/precos/importacoes", "post", ["200", "201", "400", "401", "403", "422", "503"]],
  ["/precos/importacoes/{lote_id}", "get", ["200", "400", "401", "403", "404", "422", "503"]],
  ["/precos/importacoes/{lote_id}", "patch", ["200", "400", "401", "403", "404", "409", "422", "503"]],
  ["/precos/importacoes/{lote_id}/linhas/{numero}", "patch", ["200", "400", "401", "403", "404", "409", "422", "503"]],
  ["/precos/importacoes/{lote_id}/confirmar", "post", ["200", "400", "401", "403", "404", "409", "422", "503"]],
];
const COMPONENTES = [
  "CampoDaImportacaoDePrecos", "MapeamentoDePrecos", "LeituraDeTabelaDePrecos", "TextosDoPrecoNaPlanilha",
  "PrecoDaPlanilha", "MensagemDaImportacaoDePrecos", "InsumoDaLinha", "FornecedorDaLinha", "PrecoJaCadastrado",
  "LinhaDaImportacaoDePrecos", "ParametrosDePrecos", "CategoriaDaPlanilha", "PendenciaDoLote", "FornecedorParaAssociar",
  "ImportacaoDePrecos", "ValoresDoPrecoEditados", "EdicaoDaLinhaDePreco", "ParametrosDaImportacaoDePrecos",
];

@Module({
  controllers: [ImportacaoPrecosController],
  providers: [
    { provide: EmpresaService, useValue: {} }, { provide: AcessoPostgres, useValue: {} }, { provide: ImportacaoPrecosService, useValue: {} },
  ],
})
class ImportacaoPrecosOpenApiModule {}

async function gerar() {
  const app = await NestFactory.create(ImportacaoPrecosOpenApiModule, { logger: false, abortOnError: false });
  const documento = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth(
    { type: "http", scheme: "bearer" }, "HTTPBearer").build()) as unknown as Documento;
  await app.close();
  return JSON.parse(JSON.stringify(documento)) as Documento;
}

const contrato = () => JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as Documento;

test("as 7 operações da importação de preços conferem com docs/api/openapi.json e exigem as duas permissões", async () => {
  const gerado = await gerar();
  const versionado = contrato();
  assert.deepEqual(Object.keys(gerado.paths).sort(), [...new Set(OPERACOES.map(([rota]) => rota))].sort());
  for (const [rota, metodo, status] of OPERACOES) {
    const operacao = gerado.paths[rota][metodo];
    assert.equal(operacao["x-permissao"], "insumo:gerenciar", rota);
    assert.match(operacao.description ?? "", /Também exige:\*\* `preco:ver`/, rota);
    assert.deepEqual(Object.keys(operacao.responses).sort(), status, `${metodo.toUpperCase()} ${rota}`);
    assert.deepEqual(operacao, versionado.paths[rota]?.[metodo], `${metodo.toUpperCase()} ${rota} difere do contrato`);
  }
});

test("schemas da importação de preços conferem com docs/api/openapi.json", async () => {
  const gerado = await gerar();
  const versionado = contrato();
  for (const nome of COMPONENTES) assert.deepEqual(gerado.components.schemas[nome], versionado.components.schemas[nome], nome);
});
