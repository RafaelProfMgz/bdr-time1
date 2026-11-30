import assert from "node:assert/strict";
import { test } from "node:test";
import { ano, chave, codigo, data, json, normalizar, numero, referenciaObra, statusDaObra, texto } from "./celulas";

test("texto limpa espaços, descarta erros de fórmula e traços, e corta no tamanho", () => {
  assert.equal(texto("  a \n  b  "), "a b");
  assert.equal(texto(644.0), "644");
  assert.equal(texto(1.5), "1.5");
  for (const vazio of [null, undefined, "", "   ", "#REF!", "#N/D", "-", "–", "—", true, Number.NaN, "0x7"]) {
    assert.equal(texto(vazio as never), null, String(vazio));
  }
  assert.equal(texto("abcdef", 3), "abc");
  assert.equal(texto("ação", 2), "aç");
  assert.equal(texto(new Date(Date.UTC(2024, 2, 5))), "2024-03-05");
  assert.equal(texto(new Date(Date.UTC(1899, 11, 30, 10, 30))), "10:30:00");
});

test("numero só aceita número de verdade e que caiba nas colunas", () => {
  assert.equal(numero(12), "12");
  assert.equal(numero(0.1), "0.1");
  assert.equal(numero("1,5"), "1.5");
  assert.equal(numero(" -7 "), "-7");
  assert.equal(numero("9999999999999.5"), "9999999999999.5");
  for (const invalido of ["n/d", "", "1.2.3", "12abc", "10000000000000", 1e13, Number.POSITIVE_INFINITY, true, null, new Date()]) {
    assert.equal(numero(invalido as never), null, String(invalido));
  }
  assert.equal(numero(0), "0");
});

test("ano completa dois dígitos no século atual e recusa o que não é ano", () => {
  assert.equal(ano(2024), 2024);
  assert.equal(ano("22"), 2022);
  assert.equal(ano(24), 2024);
  assert.equal(ano("2023.0"), 2023);
  for (const invalido of [2024.5, 1800, 2200, "x", null, 100]) assert.equal(ano(invalido as never), null, String(invalido));
});

test("referenciaObra exige número seguido de nome", () => {
  assert.deepEqual(referenciaObra("728 - SPE FS USINA DE ETANOL"), ["728", "728 - SPE FS USINA DE ETANOL"]);
  assert.deepEqual(referenciaObra("12 Obra"), ["12", "12 Obra"]);
  assert.equal(referenciaObra("728"), null);
  assert.equal(referenciaObra("sem número"), null);
  assert.equal(referenciaObra(null), null);
});

test("normalizar, chave, status e data seguem as regras do legado", () => {
  assert.equal(normalizar("  Orçamento: "), "orcamento");
  assert.equal(normalizar("Relatório R01"), "relatorio r01");
  assert.equal(chave("CUSTO ORÇ/M² CIVIL"), "custo_orc_m2_civil");
  assert.equal(chave("???"), "coluna");
  assert.equal(statusDaObra("Finalizada"), "concluida");
  assert.equal(statusDaObra("Em Andamento"), "em_andamento");
  assert.equal(statusDaObra("indefinido"), null);
  assert.equal(statusDaObra("constructor"), null);
  assert.equal(data(new Date(Date.UTC(2024, 0, 31))), "2024-01-31");
  assert.equal(data("2024-01-31"), null);
  assert.equal(codigo("123456789012345678901234", 20), "12345678901234567890");
});

test("json mantém números e datas e descarta o que não tem valor", () => {
  assert.equal(json(1.5), 1.5);
  assert.equal(json(Number.NaN), null);
  assert.equal(json(true), true);
  assert.equal(json("#REF!"), null);
  assert.equal(json(new Date(Date.UTC(2024, 0, 2))), "2024-01-02");
  assert.equal(json("x".repeat(2500))?.toString().length, 2000);
});
