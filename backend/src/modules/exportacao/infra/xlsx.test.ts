import assert from "node:assert/strict";
import { test } from "node:test";
import ExcelJS from "exceljs";
import { CABECALHO, linhaDe } from "../domain/exportacao";
import { gerarXlsx } from "./xlsx";

test("XLSX abre, tem a aba de importação, o cabeçalho do layout e as células em texto", async () => {
  const linha = linhaDe({
    id: "1", valor: "0.5000", unidade: "kg", obra: "Obra", arquivo: "=SOMA(A1)", revisao: null, aba: "Aba", linha: 3, status: "aprovado",
  }, "ok");
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.load(await gerarXlsx([linha]) as unknown as ArrayBuffer);
  const aba = livro.getWorksheet("Importação")!;
  assert.deepEqual((aba.getRow(1).values as string[]).slice(1), [...CABECALHO]);
  assert.deepEqual((aba.getRow(2).values as unknown[]).slice(1), [
    "0.5000", "kg", "Obra", "=SOMA(A1)", "", "Aba, linha 3", "Aprovado", "ok",
  ]);
  assert.equal(aba.getCell("A2").type, ExcelJS.ValueType.String);
  assert.equal(aba.getCell("D2").type, ExcelJS.ValueType.String);
});
