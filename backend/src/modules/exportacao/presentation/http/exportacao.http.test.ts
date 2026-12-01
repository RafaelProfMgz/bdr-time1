import "reflect-metadata";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { Module, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import ExcelJS from "exceljs";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation } from "../../../../infra/http/http";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { ErroAcesso } from "../../../empresa/domain/acesso";
import { ATOR, DadosFalsos, EMPRESA_A, EMPRESA_B, item } from "../../application/dobles";
import { ExportacaoService } from "../../application/exportacao.service";
import { gerarXlsx } from "../../infra/xlsx";
import { ExportacaoController } from "./exportacao.controller";

const PERMISSOES = { [EMPRESA_A]: ["projeto:ver"], [EMPRESA_B]: ["obra:ver"] };

async function subir() {
  const dados = new DadosFalsos([
    item("1", EMPRESA_A), item("2", EMPRESA_A, { valor: null, unidade: null, status: "corrigido" }), item("3", EMPRESA_B),
  ], PERMISSOES);
  const servico = new ExportacaoService(dados, gerarXlsx, () => new Date("2026-12-01T12:00:00Z"));

  @Module({
    controllers: [ExportacaoController],
    providers: [
      {
        provide: EmpresaService,
        useValue: {
          autenticar: async (token?: string) => {
            if (token !== "Bearer valido") throw new ErroAcesso(401, "Não autenticado");
            return ATOR;
          },
        },
      },
      { provide: ExportacaoService, useValue: servico },
    ],
  })
  class Teste {}
  const app = await NestFactory.create<NestExpressApplication>(Teste, { logger: false, abortOnError: false, bodyParser: false });
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const { port } = (app as INestApplication).getHttpServer().address() as AddressInfo;
  const chamar = (corpo: unknown, cabecalhos: Record<string, string> = { Authorization: "Bearer valido", "X-Empresa-Id": EMPRESA_A }) =>
    fetch(`http://127.0.0.1:${port}/exportacao/referencias`, {
      method: "POST", headers: { "content-type": "application/json", ...cabecalhos }, body: JSON.stringify(corpo),
    });
  return { app, chamar, dados };
}

test("CSV: UTF-8 com BOM, ';', ordem pedida, sem repetir ids e com a justificativa", async (t) => {
  const { app, chamar, dados } = await subir();
  t.after(() => app.close());
  const resposta = await chamar({ formato: "csv", itens: [{ id: "2", justificativa: " Mesmo vão " }, { id: "1" }, { id: "2" }] });
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get("content-type"), "text/csv; charset=utf-8");
  assert.equal(resposta.headers.get("content-disposition"), "attachment; filename=\"referencias-2026-12-01.csv\"");
  const bytes = Buffer.from(await resposta.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.deepEqual(bytes.toString("utf8").slice(1).split("\r\n"), [
    "Valor;Unidade;Obra;Arquivo;Revisão;Página;Status de validação;Justificativa",
    ";;Armazém Norte;orcamento.xlsx;R02;Orçamento, linha 12;Corrigido;Mesmo vão",
    "1250.5000;m³;Armazém Norte;orcamento.xlsx;R02;Orçamento, linha 12;Aprovado;",
    "",
  ]);
  assert.deepEqual(dados.pedidos, [{ empresa: EMPRESA_A, ids: ["2", "1"] }]);
});

test("XLSX: arquivo que o Excel abre, no layout combinado", async (t) => {
  const { app, chamar } = await subir();
  t.after(() => app.close());
  const resposta = await chamar({ formato: "xlsx", itens: [{ id: "1", justificativa: null }] });
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load(await resposta.arrayBuffer());
  const linha = livro.getWorksheet("Importação")!.getRow(2).values as unknown[];
  assert.deepEqual(linha.slice(1), ["1250.5000", "m³", "Armazém Norte", "orcamento.xlsx", "R02", "Orçamento, linha 12", "Aprovado", ""]);
});

test("item de outra empresa ou não revisado recusa tudo com 404, sem vazar a existência", async (t) => {
  const { app, chamar } = await subir();
  t.after(() => app.close());
  const resposta = await chamar({ formato: "csv", itens: [{ id: "1" }, { id: "3" }, { id: "99" }] });
  assert.equal(resposta.status, 404);
  assert.deepEqual(await resposta.json(), { detail: "Referência não encontrada ou ainda não revisada: 3, 99" });
});

test("sem token 401, sem a permissão 403", async (t) => {
  const { app, chamar } = await subir();
  t.after(() => app.close());
  assert.equal((await chamar({ formato: "csv", itens: [{ id: "1" }] }, {})).status, 401);
  const semPermissao = await chamar({ formato: "csv", itens: [{ id: "3" }] }, { Authorization: "Bearer valido", "X-Empresa-Id": EMPRESA_B });
  assert.equal(semPermissao.status, 403);
});

test("422 no formato do FastAPI para formato, lista e id inválidos", async (t) => {
  const { app, chamar } = await subir();
  t.after(() => app.close());
  const resposta = await chamar({ formato: "pdf", itens: [{ id: "abc", justificativa: "x".repeat(501) }, 5] });
  assert.equal(resposta.status, 422);
  const { detail } = await resposta.json() as { detail: { type: string; loc: (string | number)[] }[] };
  assert.deepEqual(detail.map(({ type, loc }) => [type, loc.join(".")]), [
    ["literal_error", "body.formato"],
    ["string_pattern_mismatch", "body.itens.0.id"],
    ["string_too_long", "body.itens.0.justificativa"],
    ["model_attributes_type", "body.itens.1"],
  ]);
  const vazio = await chamar({ formato: "csv", itens: [] });
  assert.equal(vazio.status, 422);
  assert.equal(((await vazio.json()) as { detail: { type: string }[] }).detail[0].type, "too_short");
  const semCampos = await (await chamar({})).json() as { detail: { type: string; loc: string[] }[] };
  assert.deepEqual(semCampos.detail.map(({ type, loc }) => [type, loc.join(".")]), [["missing", "body.formato"], ["missing", "body.itens"]]);
});
