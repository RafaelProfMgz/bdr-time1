import assert from "node:assert/strict";
import { test } from "node:test";
import { celulasDaLinha, flutuanteJson, flutuantePython, lerValores, textoPython } from "./celula-planilha";

test("flutuantePython segue o repr do Python", () => {
  const casos: [number, string][] = [
    [150, "150.0"], [12.5, "12.5"], [0, "0.0"], [-0, "-0.0"], [0.1, "0.1"], [0.0001, "0.0001"], [0.00001, "1e-05"],
    [1.5e-7, "1.5e-07"], [1e15, "1000000000000000.0"], [1e16, "1e+16"], [1.25e22, "1.25e+22"], [-3, "-3.0"],
  ];
  for (const [numero, esperado] of casos) assert.equal(flutuantePython(numero), esperado, String(numero));
});

test("flutuanteJson segue a serialização de float do legado", () => {
  const casos: [number, string][] = [
    [150, "150.0"], [12.5, "12.5"], [0, "0.0"], [0.0001, "0.0001"], [0.000015, "0.000015"], [1e-6, "1e-6"],
    [1.234e-6, "1.234e-6"], [1e-7, "1e-7"], [5e-324, "5e-324"], [123456789012345, "123456789012345.0"],
    [1e15, "1000000000000000.0"], [1e16, "1e16"], [1.2345678901234567e19, "1.2345678901234567e19"], [-1.5e-7, "-1.5e-7"],
  ];
  for (const [numero, esperado] of casos) assert.equal(flutuanteJson(numero), esperado, String(numero));
});

test("lerValores mantém inteiros exatos e devolve decimais como o Python os escreveria", () => {
  const valores = lerValores('["Cimento", 150.0, 7, 12.50, 9007199254740993, -0, 1e2, 0.0000001, true, null, ""]');
  assert.equal(JSON.stringify(valores), '["Cimento",150.0,7,12.5,9007199254740993,0,100.0,1e-7,true,null,""]');
});

test("lerValores devolve lista vazia para JSON que não é lista", () => {
  assert.deepEqual(lerValores('{"a": 1}'), []);
  assert.deepEqual(lerValores("[]"), []);
});

test("celulasDaLinha numera colunas a partir de 1, ignora vazios e usa o cabeçalho da coluna", () => {
  const linha = lerValores('["102", null, "", "Cimento", 32.5, 0, false]');
  const cabecalho = lerValores('["Centro de Custo", "x", "y", "  Descrição ", 0, "", "Pago"]');
  assert.equal(JSON.stringify(celulasDaLinha(linha, cabecalho)), JSON.stringify([
    { coluna: 1, cabecalho: "Centro de Custo", valor: "102" },
    { coluna: 4, cabecalho: "Descrição", valor: "Cimento" },
    { coluna: 5, cabecalho: null, valor: JSON.parse("32.5") },
    { coluna: 6, cabecalho: null, valor: 0 },
    { coluna: 7, cabecalho: "Pago", valor: false },
  ]));
});

test("textoPython converte o cabeçalho como str() e trata valores falsos como ausentes", () => {
  assert.equal(textoPython(null), null);
  assert.equal(textoPython(""), null);
  assert.equal(textoPython(false), null);
  assert.equal(textoPython(true), "True");
  assert.equal(textoPython("  A  "), "A");
  assert.equal(textoPython(lerValores("[2026]")[0]), "2026");
  assert.equal(textoPython(lerValores("[2.50]")[0]), "2.5");
  assert.equal(textoPython(lerValores("[0.0]")[0]), null);
  assert.equal(textoPython(lerValores("[0.0000001]")[0]), "1e-07");
});
