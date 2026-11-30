import assert from "node:assert/strict";
import { test } from "node:test";
import { lerConsulta, lerDocumentoId, lerNovoArquivo } from "./arquivos.schema";

const SHA = "b".repeat(64);
const BASE = { nome_arquivo: "a.pdf", tamanho_bytes: 10, sha256: SHA, entidade: "obra", entidade_id: "7" };

function falhas(leitura: { ok: boolean; detail?: object[] }) {
  assert.equal(leitura.ok, false);
  return leitura.detail;
}

test("corpo válido ganha os padrões: content_type e disciplina nulos, extras ignorados", () => {
  assert.deepEqual(lerNovoArquivo({ ...BASE, extra: 1 }), {
    ok: true, valor: { ...BASE, content_type: null, disciplina: null },
  });
});

test("nome e disciplina são aparados antes de validar; entidade_id e content_type não", () => {
  const lido = lerNovoArquivo({ ...BASE, nome_arquivo: "\u00a0 a.pdf\t", disciplina: " Estrutura ", entidade_id: " 7 ", content_type: " x " });
  assert.deepEqual(lido, {
    ok: true, valor: { ...BASE, nome_arquivo: "a.pdf", disciplina: "Estrutura", entidade_id: " 7 ", content_type: " x " },
  });
});

test("faltando, tipo errado e limites saem como o Pydantic, na ordem dos campos", () => {
  const corpo = { tamanho_bytes: 0, sha256: "ABC", entidade: "casa", entidade_id: "", content_type: "x".repeat(121), disciplina: 3, nome_arquivo: "   " };
  assert.deepEqual(falhas(lerNovoArquivo(corpo)), [
    { type: "string_too_short", loc: ["body", "nome_arquivo"], msg: "String should have at least 1 character", input: "   ", ctx: { min_length: 1 } },
    { type: "greater_than", loc: ["body", "tamanho_bytes"], msg: "Input should be greater than 0", input: 0, ctx: { gt: 0 } },
    { type: "string_pattern_mismatch", loc: ["body", "sha256"], msg: "String should match pattern '^[0-9a-f]{64}$'", input: "ABC", ctx: { pattern: "^[0-9a-f]{64}$" } },
    { type: "string_too_long", loc: ["body", "content_type"], msg: "String should have at most 120 characters", input: "x".repeat(121), ctx: { max_length: 120 } },
    {
      type: "literal_error", loc: ["body", "entidade"],
      msg: "Input should be 'obra', 'fornecedor', 'orcamento', 'controle_proposta' or 'armazem_graneleiro'", input: "casa",
      ctx: { expected: "'obra', 'fornecedor', 'orcamento', 'controle_proposta' or 'armazem_graneleiro'" },
    },
    { type: "string_too_short", loc: ["body", "entidade_id"], msg: "String should have at least 1 character", input: "", ctx: { min_length: 1 } },
    { type: "string_type", loc: ["body", "disciplina"], msg: "Input should be a valid string", input: 3 },
  ]);
});

test("tamanho acima de 500 MB, campos obrigatórios ausentes e corpo que não é objeto", () => {
  assert.deepEqual(falhas(lerNovoArquivo({ ...BASE, tamanho_bytes: 524288001 })), [
    { type: "less_than_equal", loc: ["body", "tamanho_bytes"], msg: "Input should be less than or equal to 524288000", input: 524288001, ctx: { le: 524288000 } },
  ]);
  assert.equal(lerNovoArquivo({ ...BASE, tamanho_bytes: 524288000 }).ok, true);
  assert.deepEqual(falhas(lerNovoArquivo({}))!.map((erro) => (erro as { loc: string[] }).loc), [
    ["body", "nome_arquivo"], ["body", "tamanho_bytes"], ["body", "sha256"], ["body", "entidade"], ["body", "entidade_id"],
  ]);
  assert.deepEqual(falhas(lerNovoArquivo(undefined)), [{ type: "missing", loc: ["body"], msg: "Field required", input: null }]);
  assert.deepEqual(falhas(lerNovoArquivo([])), [
    { type: "model_attributes_type", loc: ["body"], msg: "Input should be a valid dictionary or object to extract fields from", input: [] },
  ]);
});

test("null só vale nos campos opcionais", () => {
  assert.equal(lerNovoArquivo({ ...BASE, content_type: null, disciplina: null }).ok, true);
  assert.deepEqual(falhas(lerNovoArquivo({ ...BASE, entidade_id: null })), [
    { type: "string_type", loc: ["body", "entidade_id"], msg: "Input should be a valid string", input: null },
  ]);
});

test("documento_id do caminho: inteiro de 1 a 2**63-1, sem perder precisão", () => {
  assert.deepEqual(lerDocumentoId("12"), { ok: true, valor: "12" });
  assert.deepEqual(lerDocumentoId(" 1_2 "), { ok: true, valor: "12" });
  assert.deepEqual(lerDocumentoId("9223372036854775807"), { ok: true, valor: "9223372036854775807" });
  assert.deepEqual(falhas(lerDocumentoId("abc")), [
    { type: "int_parsing", loc: ["path", "documento_id"], msg: "Input should be a valid integer, unable to parse string as an integer", input: "abc" },
  ]);
  assert.deepEqual(falhas(lerDocumentoId("0")), [
    { type: "greater_than", loc: ["path", "documento_id"], msg: "Input should be greater than 0", input: "0", ctx: { gt: 0 } },
  ]);
  const grande = falhas(lerDocumentoId("9223372036854775808")) as { ctx: { le: unknown }; msg: string }[];
  assert.equal(grande[0].msg, "Input should be less than or equal to 9223372036854775807");
  assert.equal(JSON.stringify(grande[0].ctx), '{"le":9223372036854775807}');
});

test("consulta exige entidade e entidade_id e usa o último valor repetido", () => {
  assert.deepEqual(lerConsulta({ entidade: ["fornecedor", "obra"], entidade_id: "7" }), {
    ok: true, valor: { entidade: "obra", entidade_id: "7" },
  });
  assert.deepEqual(falhas(lerConsulta({})), [
    { type: "missing", loc: ["query", "entidade"], msg: "Field required", input: null },
    { type: "missing", loc: ["query", "entidade_id"], msg: "Field required", input: null },
  ]);
  assert.deepEqual(falhas(lerConsulta({ entidade: "x", entidade_id: "y".repeat(41) }))!.map((erro) => (erro as { type: string }).type), [
    "literal_error", "string_too_long",
  ]);
  assert.equal(lerConsulta({ entidade: "obra", entidade_id: " " }).ok, true);
});
