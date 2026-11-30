import assert from "node:assert/strict";
import { test } from "node:test";
import { dinheiro, paraDec4, produtoArredondado, textoDec4, totalComBdi, produto8 } from "./ficticio-decimal";

test("converte decimais de até 4 casas sem perder precisão", () => {
  assert.equal(textoDec4(paraDec4("12.5")), "12.5000");
  assert.equal(textoDec4(paraDec4("-0.0001")), "-0.0001");
  assert.throws(() => paraDec4("1.23456"));
  assert.equal(dinheiro(7.2, 4), "7.2000");
});

test("arredonda o produto para 2 casas com empate para o par", () => {
  assert.equal(produtoArredondado(paraDec4("2.5"), paraDec4("1.0005")), "2.50"); // 2,50125
  assert.equal(produtoArredondado(paraDec4("0.5"), paraDec4("0.0005")), "0.00"); // 0,00025
  assert.equal(produtoArredondado(paraDec4("1.5"), paraDec4("0.0100")), "0.02"); // 0,015 -> par
  assert.equal(produtoArredondado(paraDec4("2.5"), paraDec4("0.0100")), "0.02"); // 0,025 -> par
});

test("aplica o BDI sobre o total exato", () => {
  const total = produto8(paraDec4("100"), paraDec4("2.5")) + produto8(paraDec4("10"), paraDec4("1.3333"));
  assert.equal(totalComBdi(total, "20.00"), "316.00"); // 263,333 * 1,2 = 315,9996
});
