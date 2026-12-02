import assert from "node:assert/strict";
import { test } from "node:test";
import { camposTecnicos, numeroBr } from "./campos-tecnicos";
import { normalizarTexto } from "./decimal";

const valor = (texto: string) => {
  const d = numeroBr(texto);
  return d ? normalizarTexto(d) : null;
};

test("numeroBr: milhar com ponto, decimal com vírgula; zero, negativo e texto não viram número", () => {
  assert.deepEqual(["53.275", "18,42", "1.234,5", "7", "0", "-3", "abc", ""].map(valor), ["53275", "18.42", "1234.5", "7", null, null, null, null]);
});

test("unidades: sacas viram toneladas (saca de 60 kg) e t/h, ton/h e m² saem na forma canônica", () => {
  const campos = camposTecnicos([
    [1, "Capacidade de 1.234,5 sacas. Silo com diâmetro Ø = 12,5 m."],
    [2, "Secador de 40 ton/h. Pré limpeza 75,5 t/h. Casa de Máquinas 30 m² em planta."],
  ]);
  assert.deepEqual(campos.map((c) => [c.campo, c.valor, c.unidade, c.pagina]), [
    ["capacidade_sacas", "1234.5", "sc", 1],
    ["capacidade", "74.07", "t", 1],
    ["diametro_silo", "12.5", "m", 1],
    ["area_casa_maquinas", "30", "m²", 2],
    ["vazao_secador", "40", "t/h", 2],
    ["vazao_pre_limpeza", "75.5", "t/h", 2],
  ]);
});

test("unidades: diâmetro em m² ou em cm não é diâmetro do silo em metros", () => {
  assert.deepEqual(camposTecnicos([[1, "Silo com diâmetro 10 m² de base."], [2, "Silo com diâmetro 40 cm."]]), []);
});
