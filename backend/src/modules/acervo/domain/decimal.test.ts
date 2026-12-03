import assert from "node:assert/strict";
import { test } from "node:test";
import { decimaisIguais, decimalLegado } from "./decimal";

test("decimalLegado reproduz str(Decimal(texto)) do Python", () => {
  const esperado: [string, string][] = [
    ["100", "100"], ["100.0", "100.0"], ["12.50", "12.50"], ["+5", "5"], [".5", "0.5"], ["5.", "5"],
    ["00012.5", "12.5"], ["1e3", "1E+3"], ["1E3", "1E+3"], ["1.5e+2", "1.5E+2"], ["25e-2", "0.25"],
    ["1e-7", "1E-7"], ["0.0000001", "1E-7"], ["0.000001", "0.000001"], ["0.00000001", "1E-8"], ["0e5", "0E+5"],
    ["0.000", "0.000"], ["-0", "-0"], ["-0.0", "-0.0"], ["9999999999999.9999", "9999999999999.9999"],
    ["12.345678", "12.345678"], ["0.1234567890123456", "0.1234567890123456"], ["1000", "1000"],
  ];
  for (const [entrada, saida] of esperado) assert.equal(decimalLegado(entrada), saida, entrada);
});

test("decimaisIguais compara o valor, não o texto: escala, expoente e sinal do zero", () => {
  assert.ok(decimaisIguais("12.5000", "12.5"));
  assert.ok(decimaisIguais("012.50", "12.5"));
  assert.ok(decimaisIguais("0.0000", "-0"));
  assert.ok(decimaisIguais("0.0000", "0e5"));
  assert.ok(decimaisIguais("1000.0000", "1e3"));
  assert.ok(decimaisIguais("0.2500", "25e-2"));
  assert.ok(!decimaisIguais("12.50001", "12.5000"));
  assert.ok(!decimaisIguais("-1", "1"));
  assert.ok(!decimaisIguais("100", "1e3"));
});

test("decimaisIguais não materializa expoentes grandes", () => {
  assert.ok(!decimaisIguais("32.5000", "1e-99999999"));
  assert.ok(decimaisIguais("0", "0e99999999"));
});

test("decimais malformados são erro de programação", () => {
  assert.throws(() => decimalLegado("abc"));
  assert.throws(() => decimaisIguais("", "1"));
});

test("decimaisIguais é linear com muitos zeros entre dois dígitos", () => {
  const longo = `1${"0".repeat(100_000)}1`;
  const inicio = performance.now();
  assert.equal(decimaisIguais(longo, `${longo}.000`), true);
  assert.ok(performance.now() - inicio < 500, "decimaisIguais demorou demais");
});
