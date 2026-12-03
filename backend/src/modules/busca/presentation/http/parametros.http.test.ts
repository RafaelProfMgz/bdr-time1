import assert from "node:assert/strict";
import { test } from "node:test";
import { UnprocessableEntityException } from "@nestjs/common";
import { parametrosHistorico, parametrosItens, parametrosOrcamentos, parametrosTextos } from "./parametros.http";

function erros(chamada: () => unknown) {
  try {
    chamada();
  } catch (erro) {
    assert.ok(erro instanceof UnprocessableEntityException);
    return (erro.getResponse() as { detail: object[] }).detail;
  }
  return assert.fail("era esperado um 422");
}

const UUID = "83d3b65f-c090-48f6-947c-7969f70ea7d9";

test("itens: padrões e conversões", () => {
  assert.deepEqual(parametrosItens({ q: "  concreto  " }), {
    q: "concreto", obraId: undefined, insumoId: undefined, quantidade: undefined, fornecedor: undefined, limite: 20, offset: 0,
  });
  assert.deepEqual(parametrosItens({
    q: "a", obra_id: "7", insumo_id: UUID.replaceAll("-", "").toUpperCase(), quantidade: "1e3", fornecedor: "ge", limite: " 5 ", offset: "999",
  }), { q: "a", obraId: 7, insumoId: UUID, quantidade: 1000, fornecedor: "ge", limite: 5, offset: 999 });
  assert.equal(parametrosItens({ q: "a", obra_id: ["1", "5"] }).obraId, 5);
  assert.equal(parametrosItens({ q: "a", limite: "5.0" }).limite, 5);
  assert.equal(parametrosItens({ q: "a", limite: "1_0" }).limite, 10);
});

test("itens: 422 reúne todos os erros na ordem da assinatura, no formato do legado", () => {
  assert.deepEqual(erros(() => parametrosItens({
    q: "a", obra_id: "x", insumo_id: "zz", quantidade: "abc", fornecedor: "a", limite: "0", offset: "1000",
  })), [
    { type: "int_parsing", loc: ["query", "obra_id"], msg: "Input should be a valid integer, unable to parse string as an integer", input: "x" },
    { type: "uuid_parsing", loc: ["query", "insumo_id"], msg: "Input should be a valid UUID, invalid character: found `z` at 0", input: "zz", ctx: { error: "invalid character: found `z` at 0" } },
    { type: "float_parsing", loc: ["query", "quantidade"], msg: "Input should be a valid number, unable to parse string as a number", input: "abc" },
    { type: "string_too_short", loc: ["query", "fornecedor"], msg: "String should have at least 2 characters", input: "a", ctx: { min_length: 2 } },
    { type: "greater_than_equal", loc: ["query", "limite"], msg: "Input should be greater than or equal to 1", input: "0", ctx: { ge: 1 } },
    { type: "less_than", loc: ["query", "offset"], msg: "Input should be less than 1000", input: "1000", ctx: { lt: 1000 } },
  ]);
});

test("q ausente, vazia ou longa demais", () => {
  assert.deepEqual(erros(() => parametrosTextos({})), [{ type: "missing", loc: ["query", "q"], msg: "Field required", input: null }]);
  assert.deepEqual(erros(() => parametrosTextos({ q: "  " })), [
    { type: "string_too_short", loc: ["query", "q"], msg: "String should have at least 1 character", input: "  ", ctx: { min_length: 1 } },
  ]);
  const longa = "a".repeat(201);
  assert.deepEqual(erros(() => parametrosOrcamentos({ q: longa })), [
    { type: "string_too_long", loc: ["query", "q"], msg: "String should have at most 200 characters", input: longa, ctx: { max_length: 200 } },
  ]);
  assert.equal(parametrosOrcamentos({ q: "a".repeat(200) }).q.length, 200);
});

test("limites de obra_id e quantidade", () => {
  assert.deepEqual(erros(() => parametrosItens({ q: "a", obra_id: "3000000000", quantidade: "1e13" })), [
    { type: "less_than_equal", loc: ["query", "obra_id"], msg: "Input should be less than or equal to 2147483647", input: "3000000000", ctx: { le: 2147483647 } },
    { type: "less_than_equal", loc: ["query", "quantidade"], msg: "Input should be less than or equal to 1000000000000", input: "1e13", ctx: { le: 1000000000000 } },
  ]);
  assert.equal((erros(() => parametrosItens({ q: "a", obra_id: "0" }))[0] as { type: string }).type, "greater_than");
  assert.equal((erros(() => parametrosItens({ q: "a", quantidade: "0" }))[0] as { type: string }).type, "greater_than");
  assert.equal((erros(() => parametrosItens({ q: "a", quantidade: "nan" }))[0] as { type: string }).type, "less_than_equal");
  assert.equal((erros(() => parametrosItens({ q: "a", quantidade: "inf" }))[0] as { type: string }).type, "less_than_equal");
  assert.equal((erros(() => parametrosItens({ q: "a", obra_id: "" }))[0] as { type: string }).type, "int_parsing");
});

test("textos e orçamentos têm os próprios limites", () => {
  assert.deepEqual(parametrosTextos({ q: "a" }), { q: "a", obraId: undefined, limite: 10, offset: 0 });
  assert.deepEqual(parametrosOrcamentos({ q: "a" }), { q: "a", limite: 10 });
  assert.equal(erros(() => parametrosTextos({ q: "a", limite: "51" })).length, 1);
  assert.equal(erros(() => parametrosOrcamentos({ q: "a", limite: "51" })).length, 1);
  assert.equal(parametrosOrcamentos({ q: "a", limite: "50" }).limite, 50);
});

test("historico: tipo, booleano e padrões", () => {
  assert.deepEqual(parametrosHistorico({ q: "a" }), {
    q: "a", tipo: undefined, obraId: undefined, incluirPendentes: false, limite: 20, offset: 0,
  });
  assert.deepEqual(parametrosHistorico({ q: "a", tipo: "centro_custo", incluir_pendentes: "Yes", limite: "100" }),
    { q: "a", tipo: "centro_custo", obraId: undefined, incluirPendentes: true, limite: 100, offset: 0 });
  const [tipo, booleano] = erros(() => parametrosHistorico({ q: "a", tipo: "foo", incluir_pendentes: "maybe" })) as { type: string; msg: string; ctx?: object }[];
  assert.equal(tipo.type, "literal_error");
  assert.match(tipo.msg, /^Input should be 'controle_proposta', .* or 'planilha_linha'$/);
  assert.deepEqual(tipo.ctx, { expected: tipo.msg.replace("Input should be ", "") });
  assert.equal(booleano.type, "bool_parsing");
});

test("uuid: mensagens de caractere, comprimento e grupo", () => {
  const msg = (valor: string) => (erros(() => parametrosItens({ q: "a", insumo_id: valor }))[0] as { ctx: { error: string } }).ctx.error;
  assert.equal(msg("abc"), "invalid length: found 3");
  assert.equal(msg(""), "invalid length: found 0");
  assert.equal(msg("12345678-1234-1234-1234-12345678901z"), "invalid character: found `z` at 35");
  assert.equal(msg("12345678-1234-1234-1234-1234567890123"), "invalid group length in group 4: expected 12, found 13");
});

test("itens: quantidade com muitos dígitos é validada em tempo linear", () => {
  const inicio = performance.now();
  const detalhe = erros(() => parametrosItens({ q: "a", quantidade: `${"1".repeat(50_000)}x` }));
  assert.ok(performance.now() - inicio < 500, "a validação da quantidade demorou demais");
  assert.equal((detalhe[0] as { type: string }).type, "float_parsing");
  assert.equal(parametrosItens({ q: "a", quantidade: "1_000.2_5" }).quantidade, 1000.25);
  assert.equal(parametrosItens({ q: "a", quantidade: "5." }).quantidade, 5);
  assert.equal(parametrosItens({ q: "a", quantidade: ".5" }).quantidade, 0.5);
});
