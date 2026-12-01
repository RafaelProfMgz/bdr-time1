import assert from "node:assert/strict";
import { test } from "node:test";
import { CABECALHO, gerarCsv, linhaDe, type ReferenciaRevisada } from "./exportacao";

const referencia = (extra: Partial<ReferenciaRevisada> = {}): ReferenciaRevisada => ({
  id: "1", valor: "1250.5000", unidade: "m³", obra: "Armazém Norte", arquivo: "orcamento.xlsx", revisao: "R02",
  aba: "Orçamento", linha: 12, status: "corrigido", ...extra,
});

test("a linha segue o layout: valor, unidade, obra, arquivo, revisão, página, status e justificativa", () => {
  assert.deepEqual(CABECALHO, ["Valor", "Unidade", "Obra", "Arquivo", "Revisão", "Página", "Status de validação", "Justificativa"]);
  assert.deepEqual(linhaDe(referencia(), "Mesma fundação"), [
    "1250.5000", "m³", "Armazém Norte", "orcamento.xlsx", "R02", "Orçamento, linha 12", "Corrigido", "Mesma fundação",
  ]);
});

test("ausência fica em branco, nunca zero", () => {
  const linha = linhaDe(referencia({ valor: null, unidade: null, revisao: null }), null);
  assert.deepEqual([linha[0], linha[1], linha[4], linha[7]], ["", "", "", ""]);
});

test("CSV: BOM, separador ';', CRLF, escala do decimal preservada e aspas escapadas", () => {
  const csv = gerarCsv([linhaDe(referencia({ obra: "Obra; \"Sul\"" }), "linha 1\nlinha 2")]).toString("utf8");
  assert.ok(csv.startsWith("\uFEFFValor;Unidade;Obra;Arquivo;Revisão;Página;Status de validação;Justificativa\r\n"));
  assert.equal(
    csv.slice(csv.indexOf("\r\n") + 2),
    "1250.5000;m³;\"Obra; \"\"Sul\"\"\";orcamento.xlsx;R02;Orçamento, linha 12;Corrigido;\"linha 1\nlinha 2\"\r\n",
  );
});

test("CSV: texto livre que começa como fórmula é neutralizado; o valor negativo não", () => {
  const csv = gerarCsv([linhaDe(referencia({ valor: "-3.0000", arquivo: "=HYPERLINK(1)" }), "+cmd")]).toString("utf8");
  const [, linha] = csv.split("\r\n");
  const colunas = linha.split(";");
  assert.equal(colunas[0], "-3.0000");
  assert.equal(colunas[3], "'=HYPERLINK(1)");
  assert.equal(colunas[7], "'+cmd");
});

test("CSV: fórmula precedida de espaços, tabs ou BOM também é neutralizada", () => {
  for (const arquivo of ["  =1+1", "\t+cmd", "\uFEFF-2+3", " \t\uFEFF@SUM(A1)"]) {
    const csv = gerarCsv([linhaDe(referencia({ arquivo }), null)]).toString("utf8");
    const [, linha] = csv.split("\r\n");
    assert.equal(linha.split(";")[3], `'${arquivo}`, JSON.stringify(arquivo));
  }
  const csv = gerarCsv([linhaDe(referencia({ arquivo: "  Planilha = final" }), null)]).toString("utf8");
  assert.equal(csv.split("\r\n")[1].split(";")[3], "  Planilha = final");
});
