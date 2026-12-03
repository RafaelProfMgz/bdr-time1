import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizarTexto, planejarRevisao, type PrecoAtual } from "./preco";

const atual: PrecoAtual = {
  id: "7", status: "pendente", descricao: "Cimento CP-II", unidade: "saco", preco_unitario: "32.5000", centro_custo_codigo: "102",
};

test("normalizarTexto reproduz a normalização do legado", () => {
  assert.equal(normalizarTexto("  Açúcar   REFINADO. "), "acucar refinado");
  assert.equal(normalizarTexto("Aço CA-50: "), "aco ca-50");
  assert.equal(normalizarTexto("a\t\nb"), "a b");
  assert.equal(normalizarTexto("Ø m²"), "m2");
});

test("aprovar não exige justificativa e ignora a correção enviada", () => {
  const resultado = planejarRevisao(atual, { acao: "aprovar", correcao: { descricao: "outra" } });
  assert.ok("plano" in resultado);
  assert.equal(resultado.plano.status, "aprovado");
  assert.deepEqual(resultado.plano.mudancas, {});
  assert.deepEqual(resultado.plano.antes, { status: "pendente" });
  assert.deepEqual(resultado.plano.depois, { revisao: "aprovar", justificativa: null, status: "aprovado" });
});

test("rejeitar e corrigir exigem justificativa", () => {
  for (const acao of ["rejeitar", "corrigir"] as const) {
    assert.deepEqual(planejarRevisao(atual, { acao, correcao: { unidade: "kg" } }),
      { erro: "Informe a justificativa para corrigir ou rejeitar." });
  }
});

test("corrigir registra só os campos diferentes, com antes e depois", () => {
  const resultado = planejarRevisao(atual, {
    acao: "corrigir", justificativa: "Conferido na nota",
    correcao: { descricao: "Cimento CP-II", unidade: "kg", preco_unitario: "32.50", centro_custo_codigo: null },
  });
  assert.ok("plano" in resultado);
  assert.deepEqual(resultado.plano.mudancas, { unidade: "kg" });
  assert.deepEqual(resultado.plano.antes, { status: "pendente", unidade: "saco" });
  assert.deepEqual(resultado.plano.depois, { revisao: "corrigir", justificativa: "Conferido na nota", status: "corrigido", unidade: "kg" });
});

test("corrigir com preço de escala diferente mas mesmo valor não é mudança", () => {
  assert.deepEqual(planejarRevisao(atual, { acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: "32.5" } }),
    { erro: "Informe ao menos um valor diferente do atual para corrigir." });
  const mudou = planejarRevisao(atual, { acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: "32.50001" } });
  assert.ok("plano" in mudou);
  assert.deepEqual(mudou.plano.antes, { status: "pendente", preco_unitario: "32.5000" });
});

test("corrigir sem correção ou repetida com os mesmos valores é recusada", () => {
  const mensagem = "Informe ao menos um valor diferente do atual para corrigir.";
  assert.deepEqual(planejarRevisao(atual, { acao: "corrigir", justificativa: "Conferido" }), { erro: mensagem });
  assert.deepEqual(planejarRevisao(atual, { acao: "corrigir", justificativa: "Conferido", correcao: { unidade: "saco" } }), { erro: mensagem });
});

test("campo atual nulo conta como diferente de qualquer valor, inclusive texto vazio", () => {
  const semUnidade = { ...atual, unidade: null, preco_unitario: null };
  const resultado = planejarRevisao(semUnidade, {
    acao: "corrigir", justificativa: "Conferido", correcao: { unidade: "", preco_unitario: "0" },
  });
  assert.ok("plano" in resultado);
  assert.deepEqual(resultado.plano.mudancas, { unidade: "", preco_unitario: "0" });
  assert.deepEqual(resultado.plano.antes, { status: "pendente", unidade: null, preco_unitario: null });
});

test("corrigir grava o preço com a representação do Decimal do legado, na mudança e na auditoria", () => {
  for (const [enviado, gravado] of [["100", "100"], ["100.0", "100.0"], ["1e3", "1E+3"], ["0.00000001", "1E-8"], ["-0", "-0"], ["012.50", "12.50"]]) {
    const resultado = planejarRevisao(atual, { acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: enviado } });
    assert.ok("plano" in resultado, enviado);
    assert.deepEqual(resultado.plano.mudancas, { preco_unitario: gravado }, enviado);
    assert.equal(resultado.plano.depois.preco_unitario, gravado, enviado);
    assert.equal(resultado.plano.antes.preco_unitario, "32.5000", enviado);
  }
});

test("corrigir com o mesmo valor em notação científica não é mudança", () => {
  assert.deepEqual(planejarRevisao({ ...atual, preco_unitario: "1000.0000" }, { acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: "1e3" } }),
    { erro: "Informe ao menos um valor diferente do atual para corrigir." });
});

test("normalizarTexto é linear com muitos pontos e dois-pontos no meio do texto", () => {
  const longo = `x${".:".repeat(50_000)}y`;
  const inicio = performance.now();
  assert.equal(normalizarTexto(longo), longo);
  assert.equal(normalizarTexto(" .:x y.: "), "x y");
  assert.ok(performance.now() - inicio < 500, "normalizarTexto demorou demais");
});
