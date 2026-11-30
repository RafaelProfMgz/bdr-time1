import assert from "node:assert/strict";
import { test } from "node:test";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { escaladoParaTexto, fixo, lerDecimalExato, multiplicar, quantizar, arredondarSignificativos } from "./decimal-exato";
import {
  aparaPydantic, aparaPython, planejarEdicaoItem, planejarEdicaoOrcamento, prefixoDoCodigo, proximoCodigo,
  similaridadeFracao, totalDoRascunho, totalRecalculado, TotalForaDoLimite, type ItemAtual, type ItemNovo,
  type OrcamentoAtual,
} from "./orcamento";

const item = (quantidade: string, custo: string | null): ItemNovo => ({
  descricao: "x", unidade: "u", quantidade, custo_unitario: custo, estatistica_quantidade: "media",
  estatistica_custo: null, ajustado: false, n_obras: 0, origens: [],
});

test("quantizar arredonda no par mais próximo, como Decimal.quantize", () => {
  const casos: [string, number, string][] = [
    ["0.005", 2, "0.00"], ["0.015", 2, "0.02"], ["0.025", 2, "0.02"], ["0.0050001", 2, "0.01"], ["2.5", 0, "2"],
    ["3.5", 0, "4"], ["-0.005", 2, "-0.00"], ["-0.015", 2, "-0.02"], ["1e3", 2, "1000.00"], ["12.34565", 4, "12.3456"],
    ["12.34575", 4, "12.3458"], ["0", 4, "0.0000"], ["-0", 4, "0.0000"],
  ];
  for (const [entrada, casas, saida] of casos) {
    const texto = escaladoParaTexto(quantizar(lerDecimalExato(entrada), casas), casas);
    assert.equal(texto.replace(/^-(?=0\.0+$)/, ""), saida.replace(/^-(?=0\.0+$)/, ""), `${entrada} → ${casas}`);
  }
});

test("fixo escreve quantidade e custo com quatro casas", () => {
  assert.equal(fixo("10", 4), "10.0000");
  assert.equal(fixo("1e3", 4), "1000.0000");
  assert.equal(fixo(".5", 4), "0.5000");
  assert.equal(fixo("+12.5", 4), "12.5000");
  assert.equal(fixo("-0", 4), "0.0000");
});

test("arredondarSignificativos limita a 28 dígitos com ROUND_HALF_EVEN", () => {
  const exato = multiplicar(lerDecimalExato("9999999999999999.9999"), lerDecimalExato("9999999999999999.9999"));
  const arredondado = arredondarSignificativos(exato, 28);
  assert.equal(arredondado.coeficiente.toString().length, 28);
  assert.equal(arredondarSignificativos(lerDecimalExato("1.25"), 28).coeficiente, 125n);
});

test("totalDoRascunho soma só os itens com custo e arredonda uma vez, no fim", () => {
  assert.equal(totalDoRascunho([item("10", "2.5"), item("3", "0.3333")], true), "26.00");
  assert.equal(totalDoRascunho([item("0.5", "0.01")], true), "0.00");
  assert.equal(totalDoRascunho([item("0.5", "0.03")], true), "0.02");
  assert.equal(totalDoRascunho([item("1", "0.0049"), item("1", "0.0001")], true), "0.00");
  assert.equal(totalDoRascunho([item("1", null)], true), null);
  assert.equal(totalDoRascunho([item("1", "5")], false), null);
  assert.equal(totalDoRascunho([item("0", "5")], true), "0.00");
});

test("total que não cabe em numeric(16, 2) é erro interno, como no legado", () => {
  assert.equal(totalDoRascunho([item("99999999999999", "1")], true), "99999999999999.00");
  assert.throws(() => totalDoRascunho([item("100000000000000", "1")], true), TotalForaDoLimite);
  assert.throws(() => totalRecalculado("99999999999999.995", 1), TotalForaDoLimite);
});

test("totalRecalculado devolve nulo sem nenhum custo e arredonda em duas casas", () => {
  assert.equal(totalRecalculado(null, 0), null);
  assert.equal(totalRecalculado("0.00500000", 1), "0.00");
  assert.equal(totalRecalculado("123.45678900", 2), "123.46");
  assert.equal(totalRecalculado("0", 1), "0.00");
});

test("similaridadeFracao converte % em fração com quatro casas", () => {
  assert.equal(similaridadeFracao("50"), "0.5000");
  assert.equal(similaridadeFracao("100"), "1.0000");
  assert.equal(similaridadeFracao("0"), "0.0000");
  assert.equal(similaridadeFracao("33.33333"), "0.3333");
  assert.equal(similaridadeFracao("0.005"), "0.0000");
  assert.equal(similaridadeFracao("0.015"), "0.0002");
  assert.equal(similaridadeFracao("0.025"), "0.0002");
  assert.equal(similaridadeFracao("1e2"), "1.0000");
});

test("o código usa o ano UTC e quatro dígitos", () => {
  assert.equal(prefixoDoCodigo(new Date("2026-12-31T23:59:59Z")), "ORC-2026-");
  assert.equal(prefixoDoCodigo(new Date("2027-01-01T00:00:00Z")), "ORC-2027-");
  assert.equal(proximoCodigo("ORC-2026-", 0), "ORC-2026-0001");
  assert.equal(proximoCodigo("ORC-2026-", 41), "ORC-2026-0042");
  assert.equal(proximoCodigo("ORC-2026-", 12345), "ORC-2026-12346");
});

test("aparaPydantic usa o trim do Rust e aparaPython usa o strip do Python", () => {
  assert.equal(aparaPydantic("\x85a\x85"), "a");
  assert.equal(aparaPydantic("\ufeffa"), "\ufeffa");
  assert.equal(aparaPydantic("\x1ca\x1c"), "\x1ca\x1c");
  assert.equal(aparaPython("\x1ca\x1c"), "a");
  assert.equal(aparaPython("\ufeffa"), "\ufeffa");
  assert.equal(aparaPython("\u3000 a \u2028"), "a");
});

const orcamento = (campos: Partial<OrcamentoAtual> = {}): OrcamentoAtual =>
  ({ titulo: "T", pedido_texto: "P", observacao: null, status: "rascunho", validado_por: null, ...campos });

test("editar orçamento: título nulo é erro e os textos em branco viram nulo", () => {
  assert.throws(() => planejarEdicaoOrcamento(orcamento(), { titulo: null }, "u"),
    (erro) => erro instanceof ErroAcesso && erro.status === 400 && erro.message === "O título não pode ficar vazio");
  assert.deepEqual(planejarEdicaoOrcamento(orcamento(), { pedido_texto: "  ", observacao: "\x1c" }, "u"), { pedido_texto: null });
  assert.deepEqual(planejarEdicaoOrcamento(orcamento({ observacao: "x" }), { observacao: null }, "u"), { observacao: null });
  assert.deepEqual(planejarEdicaoOrcamento(orcamento(), { pedido_texto: " novo " }, "u"), { pedido_texto: "novo" });
});

test("editar orçamento: só grava o que mudou", () => {
  assert.deepEqual(planejarEdicaoOrcamento(orcamento(), { titulo: "T", pedido_texto: "P", observacao: null, status: "rascunho" }, "u"), {});
  assert.deepEqual(planejarEdicaoOrcamento(orcamento(), { titulo: "Novo" }, "u"), { titulo: "Novo" });
  assert.deepEqual(planejarEdicaoOrcamento(orcamento(), { status: null }, "u"), {});
});

test("sair do rascunho registra quem validou; voltar a ele limpa a validação", () => {
  assert.deepEqual(planejarEdicaoOrcamento(orcamento(), { status: "validado" }, "u1"),
    { status: "validado", validado_por: "u1", validado_em: "agora" });
  assert.deepEqual(planejarEdicaoOrcamento(orcamento({ status: "validado", validado_por: "u1" }), { status: "enviado" }, "u2"),
    { status: "enviado" });
  assert.deepEqual(planejarEdicaoOrcamento(orcamento({ status: "enviado", validado_por: "u1" }), { status: "rascunho" }, "u2"),
    { status: "rascunho", validado_por: null, validado_em: null });
});

const linha = (campos: Partial<ItemAtual> = {}): ItemAtual => ({
  descricao: "Aço", unidade: "kg", quantidade: "10.0000", custo_unitario: "5.5000", estatistica_custo: "mediana",
  ajustado: false, justificativa_ajuste: null, ...campos,
});

test("editar item: mudar quantidade ou custo marca como ajustado", () => {
  assert.deepEqual(planejarEdicaoItem(linha(), { quantidade: "12.5" }, true), { quantidade: "12.5000", ajustado: true });
  assert.deepEqual(planejarEdicaoItem(linha(), { custo_unitario: "6" }, true), { custo_unitario: "6.0000", ajustado: true });
  assert.deepEqual(planejarEdicaoItem(linha({ ajustado: true }), { quantidade: "11" }, true), { quantidade: "11.0000" });
});

test("editar item: valores iguais em outra escala não mudam nada", () => {
  assert.deepEqual(planejarEdicaoItem(linha(), { quantidade: "1e1", custo_unitario: "5.50", descricao: "Aço", unidade: "kg" }, true), {});
  assert.deepEqual(planejarEdicaoItem(linha(), { quantidade: null }, true), {});
});

test("editar item: custo nulo apaga o custo e a estatística do custo", () => {
  assert.deepEqual(planejarEdicaoItem(linha(), { custo_unitario: null }, true),
    { custo_unitario: null, estatistica_custo: null, ajustado: true });
  assert.deepEqual(planejarEdicaoItem(linha({ custo_unitario: null, estatistica_custo: null }), { custo_unitario: null }, true), {});
  assert.deepEqual(planejarEdicaoItem(linha({ custo_unitario: null, estatistica_custo: null }), { custo_unitario: "0" }, true),
    { custo_unitario: "0.0000", ajustado: true });
});

test("editar item: alterar custo exige preco:ver e descrição nula é erro", () => {
  assert.throws(() => planejarEdicaoItem(linha(), { custo_unitario: "1" }, false),
    (erro) => erro instanceof ErroAcesso && erro.status === 403 && erro.message === "Sem permissão para alterar custos");
  assert.throws(() => planejarEdicaoItem(linha(), { custo_unitario: null }, false), ErroAcesso);
  assert.throws(() => planejarEdicaoItem(linha(), { descricao: null }, true),
    (erro) => erro instanceof ErroAcesso && erro.status === 400 && erro.message === "A descrição não pode ficar vazia");
  assert.deepEqual(planejarEdicaoItem(linha(), { descricao: "Novo", unidade: "" }, false), { descricao: "Novo", unidade: "" });
});

test("editar item: justificativa vazia ou nula limpa o campo", () => {
  assert.deepEqual(planejarEdicaoItem(linha({ justificativa_ajuste: "x" }), { justificativa: "" }, true), { justificativa_ajuste: null });
  assert.deepEqual(planejarEdicaoItem(linha({ justificativa_ajuste: "x" }), { justificativa: null }, true), { justificativa_ajuste: null });
  assert.deepEqual(planejarEdicaoItem(linha(), { justificativa: "  motivo " }, true), { justificativa_ajuste: "  motivo " });
  assert.deepEqual(planejarEdicaoItem(linha(), { justificativa: "" }, true), {});
});
