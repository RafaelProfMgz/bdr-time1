import assert from "node:assert/strict";
import { test } from "node:test";
import { formatarFixo } from "./arredondamento";

// Valores esperados gerados com `f"{x:.Nf}"` do Python 3.
const CASOS_4: [number, string][] = [
  [0.025 * 1.25, "0.0312"],
  [0.03125, "0.0312"],
  [0.09375, "0.0938"],
  [0.15625, "0.1562"],
  [0.21875, "0.2188"],
  [0.00005, "0.0001"],
  [0.00015, "0.0001"],
  [0.00025, "0.0003"],
  [1 / 3, "0.3333"],
  [2.5, "2.5000"],
  [109.09090909090909, "109.0909"],
  [123456789.12345, "123456789.1234"],
  [1e-7, "0.0000"],
  [1e21, "1000000000000000000000.0000"],
  [0, "0.0000"],
  [-0.00001, "-0.0000"],
];

test("formatarFixo(x, 4) arredonda como o f-string do Python, com empate para o par", () => {
  for (const [valor, esperado] of CASOS_4) assert.equal(formatarFixo(valor, 4), esperado, String(valor));
});

test("formatarFixo diverge do toFixed(4) só nos empates exatos", () => {
  assert.equal((0.03125).toFixed(4), "0.0313");
  assert.equal(formatarFixo(0.03125, 4), "0.0312");
  assert.equal((0.15625).toFixed(4), "0.1563");
  assert.equal(formatarFixo(0.15625, 4), "0.1562");
});

test("formatarFixo com escala 0 e 1: 0.5, 1.5, 2.5 e 3.5 vão para o par", () => {
  const casos: [number, number, string][] = [
    [0.5, 0, "0"], [1.5, 0, "2"], [2.5, 0, "2"], [3.5, 0, "4"], [-2.5, 0, "-2"],
    [0.25, 1, "0.2"], [0.75, 1, "0.8"], [2.5, 1, "2.5"], [0.125, 2, "0.12"], [0.375, 2, "0.38"],
  ];
  for (const [valor, casas, esperado] of casos) assert.equal(formatarFixo(valor, casas), esperado, `${valor}:${casas}`);
});

test("formatarFixo trata não finitos como o Python e recusa escala inválida", () => {
  assert.equal(formatarFixo(Infinity, 4), "inf");
  assert.equal(formatarFixo(-Infinity, 4), "-inf");
  assert.equal(formatarFixo(NaN, 4), "nan");
  assert.throws(() => formatarFixo(1, -1), RangeError);
  assert.throws(() => formatarFixo(1, 1.5), RangeError);
});
