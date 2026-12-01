import assert from "node:assert/strict";
import { test } from "node:test";
import {
  avaliarPrecos, lerData, lerParametros, sugerirCategoria,
  type ContextoPreco, type ModoPreco, type ParametrosPreco, type VigenciaCadastrada,
} from "./importacao-precos";
import type { LinhaDoLote } from "./importacao/lote";
import type { CelulaLida } from "./importacao/planilha";

const t = (texto: string): CelulaLida => ({ tipo: "texto", texto });
const n = (numero: number): CelulaLida => ({ tipo: "numero", texto: String(numero), numero });
const INSUMO = { id: "00000000-0000-4000-8000-0000000000a1", codigo: "0042", descricao: "Cimento CP-II", unidade: "saco", categoria: "material" };
const FORNECEDOR = { id: "00000000-0000-4000-8000-0000000000f1", razao_social: "Fictícia Materiais Ltda", cnpj: "00990022000146" };

function linha(numero: number, celulas: Record<string, CelulaLida | null>, extra: Partial<LinhaDoLote> = {}): LinhaDoLote {
  return { numero, celulas, edicoes: {}, excluida: false, acao: null, alvo: null, resultado: null, entidade_id: null, ...extra };
}

function contexto(modo: ModoPreco, parametros: Partial<ParametrosPreco> = {}, vigencias: VigenciaCadastrada[] = []): ContextoPreco {
  return {
    modo, parametros: { ...lerParametros({}), convencao_decimal: "virgula", moeda: "BRL", categorias: { material: "material" }, ...parametros },
    insumos: [INSUMO], fornecedores: [FORNECEDOR], vigencias,
  };
}

const referencia = (preco: CelulaLida | null, extra: Record<string, CelulaLida | null> = {}) =>
  linha(2, { descricao: t("Cimento"), unidade: t("saco"), preco_unitario: preco, categoria: t("Material"), ...extra });
const avaliar = (l: LinhaDoLote, c = contexto("referencia")) => avaliarPrecos([l], c)[0];
const erros = (l: LinhaDoLote, c?: ContextoPreco) => avaliar(l, c).mensagens.filter((m) => m.nivel === "erro").map((m) => m.mensagem);

test("decimal brasileiro com a convenção vírgula: milhar com ponto e decimal com vírgula", () => {
  const lida = avaliar(referencia(t("1.234,56")));
  assert.equal(lida.valores.preco_unitario, "1234.56");
  assert.equal(lida.status, "novo");
  assert.equal(lida.pendente, false);
  assert.equal(avaliar(referencia(t("R$ 32,50"))).valores.preco_unitario, "32.5");
});

test("convenção ponto lê 1,234.56 e recusa a vírgula decimal sem adivinhar", () => {
  const c = contexto("referencia", { convencao_decimal: "ponto" });
  assert.equal(avaliar(referencia(t("1,234.56")), c).valores.preco_unitario, "1234.56");
  assert.match(erros(referencia(t("12,5")), c)[0], /não segue a convenção escolhida/);
  assert.match(erros(referencia(t("1.5")))[0], /não segue a convenção escolhida/);
});

test("sem convenção escolhida, só inteiros são lidos; o resto pede a escolha", () => {
  const c = contexto("referencia", { convencao_decimal: null });
  assert.equal(avaliar(referencia(t("150")), c).valores.preco_unitario, "150");
  assert.match(erros(referencia(t("1,5")), c)[0], /escolha a convenção decimal/);
});

test("valor ambíguo (só separador de milhar) vira alerta e exige conferência", () => {
  const lida = avaliar(referencia(t("1.234")));
  assert.equal(lida.valores.preco_unitario, "1234");
  assert.equal(lida.conferir, true);
  assert.equal(lida.pendente, true);
  assert.match(lida.mensagens[0].mensagem, /^Linha 2: preço unitário "1.234" é ambíguo/);
  assert.equal(avaliar({ ...referencia(t("1.234")), decisoes: { conferido: true } }).pendente, false);
});

test("zero explícito permanece zero e exige conferência; vazio não vira zero", () => {
  const zero = avaliar(referencia(t("0,00")));
  assert.equal(zero.valores.preco_unitario, "0");
  assert.equal(zero.pendente, true);
  assert.equal(avaliar({ ...referencia(n(0)), decisoes: { conferido: true } }).pendente, false);
  const vazio = avaliar(referencia(null));
  assert.equal(vazio.valores.preco_unitario, null);
  assert.equal(vazio.status, "erro");
  assert.match(erros(referencia(null))[0], /não informado; uma célula vazia não vira zero/);
});

test("negativo, fórmula sem resultado, erro de célula e data no preço bloqueiam a linha", () => {
  assert.match(erros(referencia(t("-5,00")))[0], /negativo/);
  assert.match(erros(referencia(n(-5)))[0], /negativo/);
  assert.match(erros(referencia({ tipo: "formula_sem_valor", texto: "=B2*C2" }))[0], /fórmula sem resultado/);
  assert.match(erros(referencia({ tipo: "erro", texto: "#REF!" }))[0], /erro na célula/);
  assert.match(erros(referencia({ tipo: "data", texto: "2026-01-01" }))[0], /veio como data/);
});

test("precisão do destino: mais de 4 casas ou dígitos inteiros demais são erro, sem arredondar", () => {
  assert.match(erros(referencia(t("1,23456")))[0], /5 casas decimais; o destino guarda 4/);
  assert.equal(avaliar(referencia(t("1,23450"))).valores.preco_unitario, "1.2345");
  assert.match(erros(referencia(n(0.1 + 0.2)))[0], /casas decimais/);
  assert.match(erros(referencia(t("123456789012345")))[0], /passa de 14 dígitos inteiros/);
  const fornecedor = contexto("fornecedor", { fornecedor_id: FORNECEDOR.id, vigente_desde: "2026-01-01" });
  const l = linha(2, { codigo_insumo: t("0042"), unidade: t("saco"), preco_unitario: t("1234567890123") });
  assert.match(erros(l, fornecedor)[0], /passa de 12 dígitos inteiros/);
});

test("outra moeda é recusada, na célula ou na coluna de moeda", () => {
  assert.match(erros(referencia(t("US$ 10,00")))[0], /outra moeda/);
  assert.match(erros(referencia(t("10,00"), { moeda: t("USD") }))[0], /só tabelas em reais/);
  assert.equal(avaliar(referencia(t("10,00"), { moeda: t("BRL") })).status, "novo");
});

test("unidade é obrigatória e categoria só vale com o mapeamento confirmado", () => {
  assert.match(erros(referencia(t("10"), { unidade: null }))[0], /unidade não informada/);
  assert.match(erros(referencia(t("10"), { categoria: t("Mão de obra") }))[0], /sem correspondência confirmada/);
  const confirmada = contexto("referencia", { categorias: { "mao de obra": "mao_de_obra" } });
  assert.equal(avaliar(referencia(t("10"), { categoria: t("Mão de obra") }), confirmada).valores.categoria, "mao_de_obra");
  assert.equal(sugerirCategoria("referencia", "mao de obra"), "mao_de_obra");
  assert.equal(sugerirCategoria("fornecedor", "mao de obra"), null);
  const semCategoria = contexto("referencia", { categorias: { "": "verba" } });
  assert.equal(avaliar(referencia(t("10"), { categoria: null }), semCategoria).valores.categoria, "verba");
});

test("centro de custo, quantidade e referência ausentes ficam null; quantidade não substitui o preço", () => {
  const lida = avaliar(referencia(t("10"), { quantidade: t("3,5") }));
  assert.equal(lida.valores.quantidade, "3.5");
  assert.equal(lida.valores.centro_custo_codigo, null);
  assert.equal(lida.valores.referencia, null);
  assert.match(erros(referencia(null, { quantidade: t("2") }))[0], /preço unitário não informado/);
});

test("edição da prévia é interpretada com as mesmas regras", () => {
  const editada = avaliar({ ...referencia(t("abc")), edicoes: { preco_unitario: "12,30" } });
  assert.equal(editada.valores.preco_unitario, "12.3");
  assert.equal(editada.status, "novo");
});

const fornecedorBase = (celulas: Record<string, CelulaLida | null> = {}, extra: Partial<LinhaDoLote> = {}) =>
  linha(3, { codigo_insumo: t("0042"), unidade: t("saco"), preco_unitario: t("32,50"), ...celulas }, extra);
const loteFornecedor = (parametros: Partial<ParametrosPreco> = {}, vigencias: VigenciaCadastrada[] = []) =>
  contexto("fornecedor", { fornecedor_id: FORNECEDOR.id, vigente_desde: "2026-11-01", ...parametros }, vigencias);

test("modo fornecedor: insumo pelo código (texto, zeros preservados), descrição do catálogo, fornecedor e vigência do lote", () => {
  const lida = avaliar(fornecedorBase({ codigo_no_fornecedor: t("000123") }), loteFornecedor());
  assert.equal(lida.status, "novo");
  assert.equal(lida.valores.descricao, INSUMO.descricao);
  assert.deepEqual(lida.insumo, INSUMO);
  assert.equal(lida.fornecedor?.id, FORNECEDOR.id);
  assert.equal(lida.valores.vigente_desde, "2026-11-01");
  assert.equal(lida.valores.codigo_no_fornecedor, "000123");
});

test("vigência é obrigatória e nunca vira a data de hoje; a coluna aceita data e DD/MM/AAAA", () => {
  assert.match(erros(fornecedorBase(), loteFornecedor({ vigente_desde: null }))[0], /a data de hoje não é usada/);
  const daColuna = avaliar(fornecedorBase({ vigente_desde: t("15/03/2026") }), loteFornecedor({ vigente_desde: null }));
  assert.equal(daColuna.valores.vigente_desde, "2026-03-15");
  assert.equal(avaliar(fornecedorBase({ vigente_desde: { tipo: "data", texto: "2026-02-01" } }), loteFornecedor()).valores.vigente_desde, "2026-02-01");
  assert.match(erros(fornecedorBase({ vigente_desde: t("31/02/2026") }), loteFornecedor())[0], /não é uma data válida/);
  assert.match(erros(fornecedorBase({ vigente_desde: n(46000) }), loteFornecedor())[0], /veio como número/);
  assert.equal(lerData("2026-12-01"), "2026-12-01");
});

test("unidade diferente da do insumo exige correção, sem converter caixa em unidade", () => {
  assert.match(erros(fornecedorBase({ unidade: t("cx") }), loteFornecedor())[0], /diferente da unidade do insumo \(saco\); o preço não é convertido/);
  assert.equal(avaliar(fornecedorBase({ unidade: t("SACO") }), loteFornecedor()).status, "novo");
});

test("código fora do catálogo pede associação ou aprovação explícita de insumo novo", () => {
  const sem = fornecedorBase({ codigo_insumo: t("9999"), descricao: t("Areia média"), categoria: t("Material") });
  assert.match(erros(sem, loteFornecedor())[0], /não está no catálogo/);
  const novo = avaliar({ ...sem, decisoes: { insumo: "novo" } }, loteFornecedor());
  assert.equal(novo.insumo, "novo");
  assert.equal(novo.status, "novo");
  assert.equal(novo.valores.categoria, "material");
  const associado = avaliar({ ...sem, decisoes: { insumo: INSUMO.id } }, loteFornecedor());
  assert.deepEqual(associado.insumo, INSUMO);
  assert.match(erros({ ...sem, celulas: { ...sem.celulas, descricao: null }, decisoes: { insumo: "novo" } }, loteFornecedor())[0], /obrigatória para o insumo novo/);
});

test("fornecedor da linha: CNPJ cadastrado identifica; nome não é associado por semelhança", () => {
  const semLote = loteFornecedor({ fornecedor_id: null });
  assert.equal(avaliar(fornecedorBase({ fornecedor: t("00.990.022/0001-46") }), semLote).fornecedor?.id, FORNECEDOR.id);
  assert.match(erros(fornecedorBase({ fornecedor: t("Fictícia Materiais") }), semLote)[0], /não identificado pelo CNPJ/);
  const associado = avaliar(fornecedorBase({ fornecedor: t("Fictícia Materiais") }, { decisoes: { fornecedor_id: FORNECEDOR.id } }), semLote);
  assert.equal(associado.status, "novo");
  assert.match(erros(fornecedorBase(), semLote)[0], /fornecedor não informado/);
});

const vigencia = (preco: string, vigente_desde = "2026-11-01"): VigenciaCadastrada => ({
  id: "00000000-0000-4000-8000-0000000000e1", insumo_id: INSUMO.id, fornecedor_id: FORNECEDOR.id, vigente_desde, preco, versao: "v1",
});

test("mesma vigência com o mesmo preço é já cadastrado; preço diferente é conflito que exige decisão com justificativa", () => {
  const igual = avaliar(fornecedorBase(), loteFornecedor({}, [vigencia("32.5000")]));
  assert.equal(igual.status, "duplicado");
  assert.equal(igual.conflito, false);
  assert.equal(igual.pendente, false);

  const diferente = avaliar(fornecedorBase(), loteFornecedor({}, [vigencia("30.0000")]));
  assert.equal(diferente.conflito, true);
  assert.equal(diferente.pendente, true);
  assert.equal(avaliar(fornecedorBase({}, { acao: "manter" }), loteFornecedor({}, [vigencia("30.0000")])).pendente, false);
  assert.match(erros(fornecedorBase({}, { acao: "substituir" }), loteFornecedor({}, [vigencia("30.0000")]))[0], /justificativa/);
  const substituir = avaliar(fornecedorBase({}, { acao: "substituir", decisoes: { justificativa: "Tabela corrigida pelo fornecedor" } }),
    loteFornecedor({}, [vigencia("30.0000")]));
  assert.equal(substituir.pendente, false);
});

test("vigência anterior à mais recente avisa que fica no histórico e não vira o preço atual", () => {
  const antiga = avaliar(fornecedorBase(), loteFornecedor({ vigente_desde: "2025-01-01" }, [vigencia("30.0000", "2026-06-01")]));
  assert.equal(antiga.status, "alerta");
  assert.equal(antiga.pendente, false);
  assert.match(antiga.mensagens[0].mensagem, /anterior à mais recente \(2026-06-01\)/);
});

test("mesmo insumo, fornecedor e vigência repetidos no arquivo são erro na segunda linha", () => {
  const [primeira, segunda] = avaliarPrecos([fornecedorBase(), { ...fornecedorBase(), numero: 4 }], loteFornecedor());
  assert.equal(primeira.status, "novo");
  assert.match(segunda.mensagens[0].mensagem, /^Linha 4: mesmo insumo, fornecedor e vigência da linha 3/);
});

test("linha excluída não gera pendência", () => {
  const excluida = avaliar({ ...referencia(null), excluida: true });
  assert.equal(excluida.status, "excluida");
  assert.equal(excluida.pendente, false);
});

test("parâmetros desconhecidos ou de tipo errado viram ausência", () => {
  assert.deepEqual(lerParametros({ convencao_decimal: "x", moeda: "USD", categorias: { a: 1, b: "material" } }), {
    convencao_decimal: null, moeda: null, fornecedor_id: null, vigente_desde: null, categorias: { b: "material" },
  });
});
