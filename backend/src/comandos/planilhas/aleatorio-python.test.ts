import assert from "node:assert/strict";
import { test } from "node:test";
import { AleatorioPython } from "./aleatorio-python";

// Valores gerados por `random.Random(semente)` do Python 3.12.
test("reproduz random, randint e uniform do Python", () => {
  const r = new AleatorioPython(2026);
  assert.equal(r.random(), 0.11911988496396309);
  assert.equal(r.inteiro(18, 30), 26);
  assert.equal(r.inteiro(1, 3), 3);
  assert.equal(r.uniforme(1, 5000), 3236.3436859782255);
});

test("reproduz sample (por reserva e por conjunto), choice e choices", () => {
  const trinta = [...Array(38).keys()];
  assert.deepEqual(new AleatorioPython(2026).amostra(trinta, 20), [7, 20, 32, 35, 6, 14, 26, 25, 18, 17, 31, 23, 24, 30, 15, 29, 34, 37, 0, 2]);
  assert.deepEqual(new AleatorioPython(7).amostra([...Array(200).keys()], 12), [82, 38, 101, 166, 12, 18, 137, 24, 93, 149, 14, 129]);
  const r = new AleatorioPython(7);
  assert.equal(r.escolher(["a", "b", "c", "d", "e"]), "c");
  assert.equal(r.escolherComPeso(["x", "y", "z"], [70, 10, 20]), "z");
});

test("recusa amostra maior que a população", () => {
  assert.throws(() => new AleatorioPython(1).amostra([1, 2], 3));
});
