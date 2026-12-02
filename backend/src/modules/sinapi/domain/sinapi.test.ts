import assert from "node:assert/strict";
import { test } from "node:test";
import {
  LIMITE_MAXIMO, LIMITE_PADRAO, normalizarCodigo, ParametroSinapiInvalido, termosDe, validarBusca, validarComposicao,
  validarReferencia,
} from "./sinapi";

test("referência: UF em maiúsculas, regime fechado e mês AAAA-MM opcional", () => {
  assert.deepEqual(validarReferencia({ uf: " mt ", regime: "desonerado" }), { uf: "MT", regime: "desonerado", mes: null });
  assert.deepEqual(validarReferencia({ uf: "SP", regime: "nao_desonerado", mes: "2026-08" }), {
    uf: "SP", regime: "nao_desonerado", mes: "2026-08",
  });
  assert.throws(() => validarReferencia({ uf: "XX", regime: "desonerado" }), ParametroSinapiInvalido);
  assert.throws(() => validarReferencia({ uf: "MT", regime: "onerado" }), ParametroSinapiInvalido);
  assert.throws(() => validarReferencia({ uf: "MT", regime: "desonerado", mes: "2026-13" }), ParametroSinapiInvalido);
  assert.throws(() => validarReferencia({ uf: "MT", regime: "desonerado", mes: "08/2026" }), ParametroSinapiInvalido);
});

test("código: só dígitos, sem zeros à esquerda", () => {
  assert.equal(normalizarCodigo("00001379"), "1379");
  assert.equal(normalizarCodigo(" 87292 "), "87292");
  assert.equal(normalizarCodigo("0000"), null);
  assert.equal(normalizarCodigo("12A"), null);
  assert.equal(normalizarCodigo(""), null);
});

test("termos: sem acento, minúsculos e sem repetição", () => {
  assert.deepEqual(termosDe("Argamassa  ARGAMASSA, cimento; Cal hidratada"), ["argamassa", "cimento", "cal", "hidratada"]);
  assert.deepEqual(termosDe("Concreto usinado fck=25 MPa ÁÇÃO"), ["concreto", "usinado", "fck=25", "mpa", "acao"]);
});

test("busca: exige texto ou código, nunca os dois", () => {
  const base = { uf: "MT", regime: "desonerado", tipo: "insumo" };
  assert.throws(() => validarBusca(base), /texto ou código/);
  assert.throws(() => validarBusca({ ...base, texto: "areia", codigo: "1" }), /texto ou código/);
  assert.deepEqual(validarBusca({ ...base, codigo: "0370" }).criterio, { codigo: "370" });
  assert.deepEqual(validarBusca({ ...base, texto: "Areia média" }).criterio, { termos: ["areia", "media"] });
  assert.throws(() => validarBusca({ ...base, texto: "   " }), /vazio/);
});

test("busca: tipo fechado e limite entre 1 e o máximo", () => {
  const base = { uf: "MT", regime: "desonerado", texto: "areia" };
  assert.equal(validarBusca({ ...base, tipo: "insumo" }).limite, LIMITE_PADRAO);
  assert.throws(() => validarBusca({ ...base, tipo: "servico" }), ParametroSinapiInvalido);
  assert.throws(() => validarBusca({ ...base, tipo: "insumo", limite: 0 }), ParametroSinapiInvalido);
  assert.throws(() => validarBusca({ ...base, tipo: "insumo", limite: LIMITE_MAXIMO + 1 }), ParametroSinapiInvalido);
  assert.throws(() => validarBusca({ ...base, tipo: "insumo", texto: "a ".repeat(11) + "b c d e f g h i j k" }), /palavras/);
});

test("composição: código obrigatório", () => {
  assert.deepEqual(validarComposicao({ uf: "go", regime: "desonerado", codigo: "090001" }), {
    referencia: { uf: "GO", regime: "desonerado", mes: null }, codigo: "90001",
  });
  assert.throws(() => validarComposicao({ uf: "GO", regime: "desonerado", codigo: "abc" }), ParametroSinapiInvalido);
});
