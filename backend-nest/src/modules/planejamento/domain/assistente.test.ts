import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  AVISO_PRECO, PyFloat, chavesDaIa, chavesParaIa, floatPython, jsonPython, reprFloat, semPrecos, textoDaMensagem,
  usoDaFerramenta, type ValidarChaves,
} from "./assistente";
import { HABILIDADES } from "./habilidades";
import { decimalPython, recompor, RankingIndisponivel, type Chaves, type ObraReferencia } from "./planejamento";

test("habilidades embutidas são as mesmas do backend legado", () => {
  const pasta = "../backend/app/ia/habilidades";
  const legado = readdirSync(pasta).filter((nome) => nome.endsWith(".md")).sort()
    .map((nome) => readFileSync(join(pasta, nome), "utf8")).join("\n\n");
  assert.equal(HABILIDADES, legado);
});

test("decimalPython reproduz str(Decimal)", () => {
  const casos: [string, string][] = [
    ["4800", "4800"], ["4800.50", "4800.50"], ["1e3", "1E+3"], ["1E+3", "1E+3"], ["0.000", "0.000"], ["0E-8", "0E-8"],
    ["0.00000001", "1E-8"], ["0.0000012", "0.0000012"], ["-0", "-0"], ["+5", "5"], ["5.", "5"], ["  12.5 ", "12.5"],
    [".5", "0.5"], ["123456789.123", "123456789.123"], ["1.5e-7", "1.5E-7"], ["100e-2", "1.00"],
  ];
  for (const [entrada, esperado] of casos) assert.equal(decimalPython(entrada), esperado, entrada);
});

test("reprFloat e jsonPython seguem o json.dumps do Python", () => {
  const casos: [number, string][] = [
    [0, "0.0"], [1200, "1200.0"], [1.1, "1.1"], [4.166666666666666, "4.166666666666666"], [1e16, "1e+16"],
    [1234567890123456, "1234567890123456.0"], [0.0001, "0.0001"], [0.00001, "1e-05"], [-2.5, "-2.5"], [1e-310, "1e-310"],
    [123.456e20, "1.23456e+22"], [5e-324, "5e-324"], [1.7976931348623157e308, "1.7976931348623157e+308"], [100, "100.0"],
  ];
  for (const [valor, esperado] of casos) assert.equal(reprFloat(valor), esperado, String(valor));
  assert.equal(
    jsonPython({ a: [1, new PyFloat(2), null, true, "ç\"\n"], b: { c: 1.5 } }),
    '{"a": [1, 2.0, null, true, "ç\\"\\n"], "b": {"c": 1.5}}',
  );
});

test("semPrecos troca linhas com dinheiro por um aviso, sem repetir", () => {
  const texto = "### Referências\nObra A custou R$ 10\nsaiu 5 reais\n\nTotal de 3 BRL\nUSD $ 4\nTaxa de 4 m³\náreais não é dinheiro\n";
  assert.equal(semPrecos(texto), [
    "### Referências", AVISO_PRECO, "", AVISO_PRECO, "Taxa de 4 m³", "áreais não é dinheiro",
  ].join("\n"));
  assert.equal(semPrecos(""), "");
  assert.equal(semPrecos("  \n linha \r\n"), "linha");
});

test("texto e ferramenta da mensagem do modelo", () => {
  const mensagem = { role: "assistant", content: [{ text: " a " }, { toolUse: { name: "x", input: {} } }, { text: "b\n" }] };
  assert.equal(textoDaMensagem(mensagem), "a \nb");
  assert.deepEqual(usoDaFerramenta(mensagem, "x"), { name: "x", input: {} });
  assert.equal(usoDaFerramenta(mensagem, "y"), undefined);
});

test("floatPython converte como float() e devolve null no que não converte", () => {
  assert.equal(floatPython(" 1_000.5 "), 1000.5);
  assert.equal(floatPython(true), 1);
  assert.equal(floatPython("abc"), null);
  assert.equal(floatPython([1]), null);
  assert.equal(floatPython("-inf"), -Infinity);
});

const VAZIAS: Omit<Chaves, "tipologia"> = { area: null, capacidade: null, comprimento: null, largura: null, altura: null, fundacao: null, uf: null };

function validadorDe(regras: Record<string, (valor: unknown) => boolean>): { validar: ValidarChaves; chamadas: Record<string, unknown>[] } {
  const chamadas: Record<string, unknown>[] = [];
  const validar: ValidarChaves = async (dados) => {
    chamadas.push({ ...dados });
    const campos = Object.entries(dados).filter(([campo, valor]) => regras[campo] && !regras[campo](valor)).map(([campo]) => campo);
    if (campos.length) return { ok: false, campos };
    return { ok: true, chaves: { ...VAZIAS, ...dados } as Chaves };
  };
  return { validar, chamadas };
}

test("chavesDaIa descarta campo inválido, apara a tipologia e normaliza a UF", async () => {
  const { validar, chamadas } = validadorDe({
    tipologia: (v) => typeof v === "string" && v.length >= 1 && [...v].length <= 80,
    area: (v) => typeof v === "number" && v >= 0,
    uf: (v) => typeof v === "string" && /^[A-Z]{2}$/.test(v),
  });
  const chaves = await chavesDaIa(
    { entendimento: "x", tipologia: `  ${"G".repeat(90)}`, area: -3, uf: " sp ", fundacao: "", extra: 1 }, "pedido", validar);
  assert.deepEqual(chaves, { ...VAZIAS, tipologia: "G".repeat(80), uf: "SP" });
  assert.deepEqual(chamadas[0], { tipologia: `  ${"G".repeat(90)}`, area: -3, uf: "SP" });

  const semTipologia = await chavesDaIa({}, "galpão de 4.800 m²", validar);
  assert.equal(semTipologia.tipologia, "galpão de 4.800 m²");
});

test("chavesDaIa cai para a tipologia do pedido quando nada valida", async () => {
  const validar: ValidarChaves = async () => ({ ok: false, campos: ["uf"] });
  const chaves = await chavesDaIa({ tipologia: "Silo", uf: "x" }, "😀".repeat(90), validar);
  assert.deepEqual(chaves, { ...VAZIAS, tipologia: "😀".repeat(80) });
});

test("chavesParaIa omite nulos e escreve decimais como o Decimal", () => {
  assert.deepEqual(chavesParaIa({ ...VAZIAS, tipologia: "Galpão", area: "1e3", uf: "SP" }), { tipologia: "Galpão", area: "1E+3", uf: "SP" });
});

const obra = (id: number): ObraReferencia => ({
  id, nome: `Obra ${id}`, tipologia: "Galpão", cidade: null, uf: null, ano: null, area_m2: null, status: "aprovado",
  comprimento: null, largura: null, altura: null, capacidade: null, fundacao: null, arquivo: null,
});

test("recompor recusa candidato desconhecido ou repetido", () => {
  const r = (id: string) => ({ id, similaridade: 50, comparados: [], ausentes: [] });
  assert.deepEqual(recompor([r("2"), r("1")], [obra(1), obra(2)]).map(({ obra }) => obra.id), [2, 1]);
  assert.throws(() => recompor([r("3")], [obra(1)]), RankingIndisponivel);
  assert.throws(() => recompor([r("1"), r("1")], [obra(1)]), RankingIndisponivel);
});
