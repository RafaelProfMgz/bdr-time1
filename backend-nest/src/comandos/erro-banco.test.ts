import assert from "node:assert/strict";
import { test } from "node:test";
import { ErroDoBanco, ehErroDoPg, origemDoLote, semValores } from "./erro-banco";
import { descreverErro } from "./obra/erros";

const SECRETO = "R$ 1.234,56 fictício";
const erroPg = (extra: Record<string, unknown> = {}) =>
  Object.assign(new Error(`invalid input syntax for type numeric: "${SECRETO}"`), { code: "22P02", severity: "ERROR", ...extra });

test("erro do pg vira código, tabela e origem, sem a mensagem do driver", () => {
  const erro = semValores(erroPg(), "item_planilha", "lote da aba Orçamento, linhas 2-9");
  assert.ok(erro instanceof ErroDoBanco);
  assert.equal(erro.message, "erro do banco (código 22P02, tabela item_planilha, origem lote da aba Orçamento, linhas 2-9)");
  assert.ok(!erro.message.includes(SECRETO));
});

test("a tabela do driver vale mais que a informada, e o arquivo entra à frente da origem", () => {
  const erro = semValores(erroPg({ table: "documento_texto" }), "item_planilha", "partes 1-2") as ErroDoBanco;
  assert.equal(erro.tabela, "documento_texto");
  assert.equal(erro.comArquivo("a.xlsx").message, "erro do banco (código 22P02, tabela documento_texto, origem a.xlsx, partes 1-2)");
});

test("descreverErro nunca devolve a mensagem de um erro do pg", () => {
  assert.equal(descreverErro(erroPg({ table: "campo_extraido" })), "erro do banco (código 22P02, tabela campo_extraido)");
  assert.equal(descreverErro(new ErroDoBanco("23505", "item_planilha", "a.xlsx")), "erro do banco (código 23505, tabela item_planilha, origem a.xlsx)");
});

test("erro que não vem do servidor Postgres não é tratado como erro do banco", () => {
  const rede = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
  assert.equal(ehErroDoPg(rede), false);
  assert.equal(semValores(rede, "x"), rede);
  assert.equal(ehErroDoPg(Object.assign(new Error("x"), { code: "ABCDE" })), false);
});

test("origem do lote traz a aba e a faixa de linhas", () => {
  assert.equal(origemDoLote([{ aba: "A", linha: 5 }, { aba: "A", linha: 2 }, { aba: "A", linha: 9 }]), "lote da aba A, linhas 2-9");
  assert.equal(origemDoLote([{ aba: "A", linha: 5 }, { aba: "B", linha: 1 }]), "lote da aba A (linha 5) até a aba B (linha 1)");
  assert.equal(origemDoLote([]), null);
});
