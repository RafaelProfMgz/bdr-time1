import assert from "node:assert/strict";
import { test } from "node:test";
import {
  documentoHistorico, documentoItem, documentoObra, documentoOrcamento, documentoTexto, numeroDoCampo,
} from "./documentos";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

test("numeroDoCampo aceita vírgula decimal e só valor finito e positivo", () => {
  assert.equal(numeroDoCampo("1.234,5"), 1234.5);
  assert.equal(numeroDoCampo(" 12.5 "), 12.5);
  assert.equal(numeroDoCampo("1e3"), 1000);
  for (const invalido of ["0", "-3", "abc", "", "Infinity", "NaN", null, undefined]) {
    assert.equal(numeroDoCampo(invalido), null, String(invalido));
  }
});

test("item leva o empresa_id da própria linha, ids como texto e quantidade numérica", () => {
  const doc = documentoItem({
    id: "9007199254740993", empresa_id: B, obra_id: 7, descricao: "Concreto", descricao_normalizada: "concreto",
    unidade: "m3", quantidade: "12.5000", insumo_id: null, insumo_codigo: null, insumo_nome: null,
  });
  assert.equal(doc.id, "9007199254740993");
  assert.equal(doc.empresa_id, B);
  assert.equal(doc.quantidade, 12.5);
  assert.equal(doc.insumo_id, null);
  assert.equal(documentoItem({ id: "1", empresa_id: A, obra_id: 1, descricao: "x", quantidade: null }).quantidade, null);
});

test("obra só leva medida revisada e mantém null para medida sem número", () => {
  const sem = documentoObra({ id: 3, empresa_id: A, nome: "N", tipologia: "T", status: "concluida", area_m2: "5000.00" });
  assert.equal(sem.area, 5000);
  assert.equal("largura" in sem, false);
  assert.equal("area_m2" in sem, false);
  const com = documentoObra({ id: 3, empresa_id: A, nome: "N", tipologia: "T", status: "concluida", area_m2: null },
    { largura: 4, altura: null });
  assert.equal(com.area, null);
  assert.equal(com.largura, 4);
  assert.equal(com.altura, null);
  assert.equal(com.empresa_id, A);
});

test("orçamento converte criado_em para segundos e leva itens e obras", () => {
  const doc = documentoOrcamento({
    id: B, empresa_id: A, codigo: "ORC-1", titulo: "T", status: "rascunho", pedido_texto: null,
    criado_em: new Date("2026-01-02T03:04:05.999Z"),
  }, ["item"], ["obra"]);
  assert.equal(doc.criado_em, Date.parse("2026-01-02T03:04:05Z") / 1000);
  assert.deepEqual([doc.itens, doc.obras, doc.empresa_id], [["item"], ["obra"], A]);
});

test("texto leva documento, obra, empresa e nome do arquivo", () => {
  assert.deepEqual(documentoTexto({ id: "5", empresa_id: B, obra_id: 2, documento_id: 9, texto: "t", nome_arquivo: "a.pdf" }),
    { id: "5", empresa_id: B, obra_id: 2, documento_id: 9, texto: "t", nome_arquivo: "a.pdf" });
});

test("histórico: id determinístico, sem dinheiro e com empresa da linha", () => {
  const doc = documentoHistorico("controle_proposta", {
    id: "12", empresa_id: B, obra_id: 4, documento_id: 8, arquivo: "p.xlsx", aba: "Aba", linha: 3, status: "aprovado",
    codificacao: "22_010", descricao: "Galpão", cliente: "Cliente", venda: "999999.00", obra_codigo: "723",
  });
  assert.equal(doc.id, "controle_proposta-12");
  assert.equal(doc.registro_id, 12);
  assert.equal(doc.empresa_id, B);
  assert.equal(doc.titulo, "22_010 · Galpão");
  assert.equal(doc.texto, "Cliente");
  assert.equal(doc.codigo, "723");
  assert.equal(JSON.stringify(doc).includes("999999"), false);
});

test("histórico: linha bruta de planilha tem status bruto, só texto e obra opcional", () => {
  const doc = documentoHistorico("planilha_linha", {
    id: "1", empresa_id: A, obra_id: null, documento_id: 2, arquivo: "x.xlsx", aba: "A", linha: 1,
    valores: ["a", 10, null, "b", "a", "c", "d"],
  });
  assert.equal(doc.status, "bruto");
  assert.equal(doc.titulo, "a · b");
  assert.equal(doc.texto, "a · b · c · d");
  assert.equal(doc.obra_id, null);
  assert.equal(documentoHistorico("centro_custo", { id: 1, empresa_id: A, obra_id: 5, documento_id: 1, aba: "A", linha: 1,
    status: "aprovado", nome: "N", codigo: "102" }).obra_id, null);
});

test("histórico: título cai na aba e o texto é cortado em 2000 caracteres", () => {
  const doc = documentoHistorico("centro_custo_descricao", {
    id: 1, empresa_id: A, documento_id: 1, aba: "Aba", linha: 1, status: "aprovado", descricao: null,
    especificacao: "x".repeat(5000), centro_custo_codigo: null,
  });
  assert.equal(doc.titulo, "Aba");
  assert.equal((doc.texto as string).length, 2000);
  assert.throws(() => documentoHistorico("inexistente", {}), /desconhecida/);
});
