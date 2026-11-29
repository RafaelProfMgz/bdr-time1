import assert from "node:assert/strict";
import test from "node:test";
import { contarClientes } from "../lib/comercial/metrics.ts";

test("orçamentos sem vínculo de cliente não criam um cliente fictício", () => {
  assert.equal(contarClientes(Array.from({ length: 8 }, () => ({ cliente: null }))), 0);
  assert.equal(contarClientes([{ cliente: "" }, { cliente: "  " }]), 0);
  assert.equal(contarClientes([]), 0);
});

test("conta clientes identificados uma vez, mesmo com vários orçamentos e lacunas", () => {
  const lista = [null, "Cooperativa Horizonte", "Cooperativa Horizonte", "Armazém do Vale", " Armazém do Vale "];
  assert.equal(contarClientes(lista.map((cliente) => ({ cliente }))), 2);
});
