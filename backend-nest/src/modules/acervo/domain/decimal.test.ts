import assert from "node:assert/strict";
import { test } from "node:test";
import { decimaisIguais, decimalAcimaDoLimite, decimalNegativo, lerDecimal } from "./decimal";

test("lerDecimal aceita número e texto decimal e devolve texto sem expoente", () => {
  assert.equal(lerDecimal(12.5), "12.5");
  assert.equal(lerDecimal(100), "100");
  assert.equal(lerDecimal(0), "0");
  assert.equal(lerDecimal(-0), "0");
  assert.equal(lerDecimal(1e-7), "0.0000001");
  assert.equal(lerDecimal(" +12.50 "), "12.50");
  assert.equal(lerDecimal("-3"), "-3");
});

test("lerDecimal recusa o que não é decimal", () => {
  for (const entrada of ["", "abc", "1e3", "1,5", ".5", "5.", null, undefined, true, {}, Number.NaN, Infinity]) {
    assert.equal(lerDecimal(entrada), undefined, String(entrada));
  }
});

test("decimaisIguais ignora zeros à esquerda e à direita e o sinal do zero", () => {
  assert.ok(decimaisIguais("12.5000", "12.5"));
  assert.ok(decimaisIguais("012.50", "12.5"));
  assert.ok(decimaisIguais("0.0000", "-0"));
  assert.ok(!decimaisIguais("12.50001", "12.5000"));
  assert.ok(!decimaisIguais("-1", "1"));
});

test("limites de preço_unitario: não negativo e abaixo de 10^13", () => {
  assert.ok(decimalNegativo("-0.01"));
  assert.ok(!decimalNegativo("-0"));
  assert.ok(!decimalAcimaDoLimite("9999999999999.9999"));
  assert.ok(decimalAcimaDoLimite("10000000000000"));
});
