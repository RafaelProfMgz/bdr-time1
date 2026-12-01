import assert from "node:assert/strict";
import { test } from "node:test";
import { FAIXAS, UNIDADES_CONHECIDAS, validarAprovacao } from "./revisao-lote";

test("as unidades conhecidas estão em minúsculas e sem espaços nas pontas, como a consulta compara", () => {
  for (const unidade of UNIDADES_CONHECIDAS) assert.equal(unidade, unidade.trim().toLowerCase(), unidade);
  assert.equal(new Set(UNIDADES_CONHECIDAS).size, UNIDADES_CONHECIDAS.length);
  for (const usual of ["m²", "m³", "kg", "un", "mês", "vb", "h"]) assert.ok(UNIDADES_CONHECIDAS.includes(usual), usual);
});

test("as faixas têm limites positivos que cabem nas colunas numéricas", () => {
  assert.ok(FAIXAS.valorUnitarioMaximo > 0 && FAIXAS.valorUnitarioMaximo < 1e12);
  assert.ok(FAIXAS.quantidadeMaxima > 0 && FAIXAS.quantidadeMaxima < 1e12);
  assert.ok(FAIXAS.totalMaximo > 0 && FAIXAS.totalMaximo < 1e14);
});

test("só a aprovação que inclui alertas exige justificativa", () => {
  assert.equal(validarAprovacao({ incluirAlertas: false }), null);
  assert.equal(validarAprovacao({ incluirAlertas: true, justificativa: "Conferido" }), null);
  assert.match(validarAprovacao({ incluirAlertas: true, justificativa: null }) ?? "", /justificativa/);
});
