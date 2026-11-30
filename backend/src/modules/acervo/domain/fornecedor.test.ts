import assert from "node:assert/strict";
import { test } from "node:test";
import { cnpjValido, dadosDoCadastro, digitosDoCnpj } from "./fornecedor";

test("cnpjValido confere os dois dígitos verificadores", () => {
  assert.ok(cnpjValido("11222333000181"));
  assert.ok(!cnpjValido("11222333000182"));
  assert.ok(!cnpjValido("11222333000191"));
  assert.ok(!cnpjValido("11111111111111"));
  assert.ok(!cnpjValido("1122233300018"));
  assert.ok(!cnpjValido("1122233300018a"));
});

test("digitosDoCnpj remove a pontuação e devolve nulo sem dígitos", () => {
  assert.equal(digitosDoCnpj("11.222.333/0001-81"), "11222333000181");
  assert.equal(digitosDoCnpj("abc"), null);
  assert.equal(digitosDoCnpj(""), null);
  assert.equal(digitosDoCnpj(undefined), null);
});

test("dadosDoCadastro guarda só campos informados e sempre o cnpj em dígitos", () => {
  assert.deepEqual(dadosDoCadastro({ razao_social: "Aço Ltda", cnpj: "11.222.333/0001-81", cidade: null, uf: "MG" }, "11222333000181"),
    { razao_social: "Aço Ltda", uf: "MG", cnpj: "11222333000181" });
  assert.deepEqual(dadosDoCadastro({ razao_social: "Aço Ltda", contato: "" }, null),
    { razao_social: "Aço Ltda", contato: "", cnpj: null });
});
