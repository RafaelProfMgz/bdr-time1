import assert from "node:assert/strict";
import { test } from "node:test";
import { ErroFerramenta } from "./ferramentas";
import { LISTAS, MAX_ITENS_INFORMADOS, TIPOLOGIAS_COM_LISTA, itensFaltantes, listaDaTipologia } from "./itens-faltantes";

const erro = (mensagem: RegExp) => (e: unknown) => e instanceof ErroFerramenta && mensagem.test(e.message);

test("itens_faltantes: acha a lista pela tipologia, sem acento nem caixa", () => {
  const casos: [string, string][] = [
    ["Armazém Graneleiro", "armazém graneleiro"], ["ARMAZENS", "armazém graneleiro"], ["UBG", "UBG (unidade de beneficiamento de grãos)"],
    ["Unidade de Beneficiamento de Grãos", "UBG (unidade de beneficiamento de grãos)"], ["silo metálico", "silo metálico"],
    ["Silos", "silo metálico"], ["Barracão industrial", "galpão/barracão"], ["galpão de classificação", "galpão/barracão"],
    ["Moega", "moega"], ["tombador hidráulico", "tombador"], ["Secador de grãos", "secador"],
  ];
  for (const [texto, tipologia] of casos) assert.equal(listaDaTipologia(texto)?.tipologia, tipologia, texto);
  assert.equal(listaDaTipologia("Hospital"), undefined);
  assert.equal(listaDaTipologia("silogismo"), undefined);
  assert.equal(TIPOLOGIAS_COM_LISTA.length, 7);
  for (const { itens } of LISTAS) assert.equal(new Set(itens.map(({ item }) => item)).size, itens.length);
});

test("itens_faltantes: compara os itens informados sem acento nem caixa e devolve só os que faltam", () => {
  const r = itensFaltantes({
    tipologia: "galpão",
    itens: ["FUNDAÇÃO em sapata", "Estrutura metálica", "Telhas e calhas", "Piso industrial 15 cm", "Para-raios (SPDA)",
      "Terraplenagem e aterro", "Instalações elétricas"],
  });
  assert.equal(r.tipologia, "galpão/barracão");
  assert.deepEqual(r.ja_levantados, [
    "Fundação", "Estrutura (pilares e tesouras)", "Cobertura (telhas, calhas e rufos)", "Piso industrial",
    "Instalações elétricas e painéis (CCM)", "Terraplenagem", "SPDA (para-raios)",
  ]);
  assert.ok(r.faltantes.includes("Drenagem pluvial"));
  assert.ok(r.faltantes.includes("Combate a incêndio"));
  assert.ok(r.faltantes.includes("Fechamento lateral"));
  assert.equal(r.faltantes.length + r.ja_levantados.length, r.itens_conferidos);
  assert.match(r.aviso, /não substitui o projeto/);
});

test("itens_faltantes: lista vazia devolve tudo; o termo casa no início da palavra", () => {
  const tudo = itensFaltantes({ tipologia: "moega", itens: [] });
  assert.equal(tudo.faltantes.length, tudo.itens_conferidos);
  assert.deepEqual(tudo.ja_levantados, []);
  const ubg = itensFaltantes({ tipologia: "UBG", itens: ["Silos pulmão", "Elevadores de canecas", "acessórios do secador"] });
  assert.ok(ubg.ja_levantados.includes("Silos pulmão e de armazenagem"));
  assert.ok(ubg.ja_levantados.includes("Secador"));
  assert.ok(ubg.faltantes.includes("Pavimentação externa e acessos"));
  assert.ok(ubg.faltantes.includes("Moega de recepção"));
});

test("itens_faltantes: tipologia sem lista ou itens inválidos são erro, nunca lista inventada", () => {
  assert.throws(() => itensFaltantes({ tipologia: "hospital", itens: [] }), erro(/^tipologia sem lista de conferência; use uma de: /));
  assert.throws(() => itensFaltantes({ itens: [] }), erro(/^informe a tipologia$/));
  assert.throws(() => itensFaltantes({ tipologia: "silo" }), erro(/^itens deve ser uma lista/));
  assert.throws(() => itensFaltantes({ tipologia: "silo", itens: ["ok", 3] }), erro(/^itens deve ser uma lista/));
  assert.throws(() => itensFaltantes({ tipologia: "silo", itens: Array(MAX_ITENS_INFORMADOS + 1).fill("x") }), erro(/no máximo/));
});
