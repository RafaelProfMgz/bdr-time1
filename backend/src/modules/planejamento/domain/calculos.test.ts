import assert from "node:assert/strict";
import { test } from "node:test";
import { aplicarBdi, calcularQuantitativo, converterUnidade } from "./calculos";
import { dividir, enxuto, fixo, inteiro, lerRacional, multiplicar, somar, subtrair } from "./decimal";
import { ErroFerramenta } from "./ferramentas";

const erro = (mensagem: RegExp) => (e: unknown) => e instanceof ErroFerramenta && mensagem.test(e.message);
const r = (texto: string) => lerRacional(texto) ?? assert.fail(texto);

test("decimal: conta exata e arredondamento só na saída, em ROUND_HALF_EVEN", () => {
  assert.equal(fixo(somar(r("0.1"), r("0.2")), 2).texto, "0.30");
  assert.equal(fixo(multiplicar(r("1.005"), inteiro(1)), 2).texto, "1.00");
  assert.equal(fixo(r("1.015"), 2).texto, "1.02");
  assert.equal(fixo(r("-2.5"), 0).texto, "-2");
  assert.equal(fixo(r("-0.001"), 2).texto, "0.00");
  assert.deepEqual(fixo(dividir(inteiro(1), inteiro(3)), 4), { texto: "0.3333", exato: false });
  assert.deepEqual(enxuto(subtrair(r("10.50"), r("0.25")), 6), { texto: "10.25", exato: true });
  assert.equal(enxuto(inteiro(1000), 4).texto, "1000");
  for (const invalido of ["1e3", "1,5", ".5", "5.", "", "abc"]) assert.equal(lerRacional(invalido), null, invalido);
  assert.throws(() => dividir(inteiro(1), inteiro(0)), RangeError);
});

test("calcular_quantitativo: área, volume, perímetro, forma e aço com fórmula e conta", () => {
  assert.deepEqual(calcularQuantitativo({ tipo: "area", comprimento: "50", largura: "20.5" }), {
    tipo: "area", quantidade: "1025.0000", unidade: "m²", formula: "comprimento × largura", conta: "50 × 20.5 = 1025.0000 m²",
  });
  assert.equal(calcularQuantitativo({ tipo: "volume", comprimento: "1.2", largura: "1.2", altura: "0.5", pecas: 12 }).quantidade, "8.6400");
  const perimetro = calcularQuantitativo({ tipo: "perímetro", comprimento: "60", largura: "25" });
  assert.deepEqual([perimetro.quantidade, perimetro.unidade, perimetro.formula], ["170.0000", "m", "2 × (comprimento + largura)"]);
  const forma = calcularQuantitativo({ tipo: "forma", comprimento: "0.3", largura: "0.4", altura: "3", pecas: "10" });
  assert.deepEqual([forma.quantidade, forma.unidade, forma.conta], ["42.0000", "m²", "(2 × (0.3 + 0.4) × 3) × 10 = 42.0000 m²"]);
  const aco = calcularQuantitativo({ tipo: "aço", volume: "35.75", taxa: "90" });
  assert.deepEqual([aco.tipo, aco.quantidade, aco.unidade], ["aco", "3217.5000", "kg"]);
  assert.equal(calcularQuantitativo({ tipo: "area", comprimento: 0.1, largura: 0.2 }).quantidade, "0.0200");
  assert.equal(calcularQuantitativo({ tipo: "area", comprimento: "0.00005", largura: "1" }).quantidade, "0.0000");
});

test("calcular_quantitativo: entrada inválida é ErroFerramenta curto, nunca valor presumido", () => {
  assert.throws(() => calcularQuantitativo({ tipo: "massa" }), erro(/^tipo deve ser/));
  assert.throws(() => calcularQuantitativo({}), erro(/^tipo deve ser/));
  assert.throws(() => calcularQuantitativo({ tipo: "area", comprimento: "10" }), erro(/^informe largura$/));
  assert.throws(() => calcularQuantitativo({ tipo: "area", comprimento: "10,5", largura: "2" }), erro(/^comprimento deve ser um decimal/));
  assert.throws(() => calcularQuantitativo({ tipo: "area", comprimento: "1e3", largura: "2" }), erro(/decimal/));
  assert.throws(() => calcularQuantitativo({ tipo: "area", comprimento: "0", largura: "2" }), erro(/maior que zero/));
  assert.throws(() => calcularQuantitativo({ tipo: "area", comprimento: "-1", largura: "2" }), erro(/maior que zero/));
  assert.throws(() => calcularQuantitativo({ tipo: "area", comprimento: Number.NaN, largura: "2" }), erro(/decimal/));
  assert.throws(() => calcularQuantitativo({ tipo: "area", comprimento: "1.1234567", largura: "2" }), erro(/decimal/));
  assert.throws(() => calcularQuantitativo({ tipo: "area", comprimento: "1", largura: "2", pecas: 0 }), erro(/^pecas/));
  assert.throws(() => calcularQuantitativo({ tipo: "area", comprimento: "1", largura: "2", pecas: 1.5 }), erro(/^pecas/));
  assert.throws(() => calcularQuantitativo({ tipo: "aco", volume: "10" }), erro(/^informe taxa$/));
});

test("aplicar_bdi: fórmula do TCU com parcelas em % e preço de venda pelo BDI exato", () => {
  const bdi = aplicarBdi({ custo_direto: "1000", ac: "4", s: "0.4", r: "1.27", g: "0.4", df: "1.23", l: "7.4", i: "6.65" });
  assert.deepEqual([bdi.bdi_pct, bdi.custo_direto, bdi.preco_venda], ["23.54", "1000.00", "1235.35"]);
  assert.deepEqual(bdi.parcelas_pct, { ac: "4", s: "0.4", r: "1.27", g: "0.4", df: "1.23", l: "7.4", i: "6.65" });
  assert.match(bdi.formula, /Acórdão TCU 2622\/2013/);
  const outro = aplicarBdi({ custo_direto: "250000.00", ac: "3", s: "0.8", r: "0.97", g: "0", df: "0.59", l: "6.16", i: "8.65" });
  assert.deepEqual([outro.bdi_pct, outro.preco_venda], ["22.47", "306185.15"]);
  const zero = aplicarBdi({ custo_direto: "10", ac: "0", s: "0", r: "0", g: "0", df: "0", l: "0", i: "0" });
  assert.deepEqual([zero.bdi_pct, zero.preco_venda], ["0.00", "10.00"]);
});

test("aplicar_bdi: toda parcela é obrigatória e fica entre 0 e 100%", () => {
  const base = { custo_direto: "1000", ac: "4", s: "0.4", r: "1.27", g: "0.4", df: "1.23", l: "7.4", i: "6.65" };
  assert.throws(() => aplicarBdi({ ...base, l: undefined }), erro(/^informe l$/));
  assert.throws(() => aplicarBdi({ ...base, i: "100" }), erro(/^i deve ser menor que 100/));
  assert.throws(() => aplicarBdi({ ...base, ac: "-1" }), erro(/^ac deve ser zero ou mais$/));
  assert.throws(() => aplicarBdi({ ...base, custo_direto: "0" }), erro(/^custo_direto deve ser maior que zero$/));
  assert.throws(() => aplicarBdi({ ...base, custo_direto: "R$ 1000" }), erro(/^custo_direto deve ser um decimal/));
});

test("converter_unidade: pares com regra fixa, nos dois sentidos", () => {
  assert.deepEqual(converterUnidade({ valor: "2.5", de: "ha", para: "m²" }), {
    valor: "2.5", de: "ha", para: "m²", resultado: "25000", regra: "1 ha = 10000 m²", arredondado: false,
  });
  assert.equal(converterUnidade({ valor: "15000", de: "m2", para: "hectares" }).resultado, "1.5");
  assert.equal(converterUnidade({ valor: "3", de: "km²", para: "ha" }).resultado, "300");
  const sacas = converterUnidade({ valor: "100", de: "kg", para: "saca" });
  assert.deepEqual([sacas.resultado, sacas.regra, sacas.arredondado], ["1.66666667", "1 saca (60 kg) = 60 kg", true]);
  assert.equal(converterUnidade({ valor: "1200", de: "sacas de 60 kg", para: "t" }).resultado, "72");
  assert.equal(converterUnidade({ valor: "2", de: "Toneladas", para: "kg" }).resultado, "2000");
  assert.equal(converterUnidade({ valor: "1500", de: "L", para: "m³" }).resultado, "1.5");
  assert.equal(converterUnidade({ valor: "0.75", de: "m3", para: "litros" }).resultado, "750");
  assert.equal(converterUnidade({ valor: "250", de: "mm", para: "m" }).resultado, "0.25");
  assert.equal(converterUnidade({ valor: "0", de: "km", para: "cm" }).resultado, "0");
  assert.equal(converterUnidade({ valor: "1", de: "m²", para: "km²" }).resultado, "0.000001");
});

test("converter_unidade: recusa par sem regra e unidade desconhecida", () => {
  assert.throws(() => converterUnidade({ valor: "10", de: "saca", para: "m³" }), erro(/^sem regra para converter saca \(60 kg\) \(massa\) em m³/));
  assert.throws(() => converterUnidade({ valor: "10", de: "saco", para: "m³" }), erro(/^unidade sem regra de conversão: saco/));
  assert.throws(() => converterUnidade({ valor: "10", de: "m", para: "m²" }), erro(/^sem regra/));
  assert.throws(() => converterUnidade({ valor: "10", de: "kg" }), erro(/^informe para$/));
  assert.throws(() => converterUnidade({ valor: "-1", de: "kg", para: "t" }), erro(/zero ou mais/));
});
