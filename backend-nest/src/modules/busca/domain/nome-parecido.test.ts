import assert from "node:assert/strict";
import { test } from "node:test";
import { nomeParecido, palavras, razaoDeSemelhanca } from "./nome-parecido";

test("nomeParecido segue o comportamento do legado", () => {
  const casos: [string, boolean][] = [
    ["Gerdau", true],
    ["gerdao", true],
    ["acos longos", true],
    ["Ger", true],
    ["Votorantim", false],
    ["Gerdau cimento", false],
    ["ltda", false],
  ];
  for (const [termo, esperado] of casos) {
    assert.equal(nomeParecido(termo, "Gerdau Aços Longos S.A. Ltda"), esperado, termo);
  }
});

test("palavras remove acento, pontuação e palavras genéricas", () => {
  assert.deepEqual(palavras("Aços e Ferros do Sul S.A. LTDA"), ["acos", "ferros", "sul", "s", "a"]);
});

test("razaoDeSemelhanca equivale ao difflib.SequenceMatcher.ratio", () => {
  const casos: [string, string, number][] = [
    ["gerdao", "gerdau", 10 / 12],
    ["abcd", "bcde", 6 / 8],
    ["abc", "abc", 1],
    ["abc", "xyz", 0],
    ["", "", 1],
    ["acme", "amce", 6 / 8],
    ["abxcd", "abcd", 8 / 9],
  ];
  for (const [a, b, esperado] of casos) {
    assert.ok(Math.abs(razaoDeSemelhanca(a, b) - esperado) < 1e-9, `${a} ${b}`);
  }
});
