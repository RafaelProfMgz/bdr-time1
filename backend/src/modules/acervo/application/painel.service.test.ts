import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Ator } from "../../empresa/application/empresa.service";
import { BASELINE, percentual } from "../domain/painel";
import { PainelService, type ContagensDoPainel } from "./painel.service";

const ATOR = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;

const contagens = (parcial: Partial<ContagensDoPainel> = {}): ContagensDoPainel => ({
  obras: 0, campos: {}, itens: 0, unidades_conhecidas: 0, itens_com_fonte: 0, campos_extraidos: 0, campos_com_fonte: 0,
  revisados: 0, pendentes: 0, rejeitados: 0, ...parcial,
});

const servico = (c: ContagensDoPainel, chamadas: unknown[][] = []) => new PainelService({
  contar: async (...args) => {
    chamadas.push(args);
    return c;
  },
});

test("percentual tem uma casa e é null sem base", () => {
  assert.equal(percentual(1, 3), "33.3");
  assert.equal(percentual(2, 3), "66.7");
  assert.equal(percentual(0, 5), "0.0");
  assert.equal(percentual(5, 5), "100.0");
  assert.equal(percentual(0, 0), null);
});

test("o painel exige obra:ver na empresa ativa e calcula os percentuais das contagens", async () => {
  const chamadas: unknown[][] = [];
  const painel = await servico(contagens({
    obras: 4, campos: { cidade: 4, ano: 3, comprimento: 1 }, itens: 10, unidades_conhecidas: 9, itens_com_fonte: 10,
    campos_extraidos: 10, campos_com_fonte: 5, revisados: 6, pendentes: 12, rejeitados: 2,
  }), chamadas).consultar(ATOR, "empresa-1");

  assert.deepEqual(chamadas, [[ATOR, "empresa-1", "obra:ver"]]);
  assert.equal(painel.obras, 4);
  assert.deepEqual(painel.cobertura_campos.find((c) => c.campo === "ano"), { campo: "ano", obras: 3, percentual: "75.0" });
  assert.deepEqual(painel.cobertura_campos.find((c) => c.campo === "fundacao"), { campo: "fundacao", obras: 0, percentual: "0.0" });
  assert.deepEqual(painel.unidades, { total: 10, conhecidas: 9, percentual: "90.0" });
  assert.deepEqual(painel.fonte, { total: 20, com_fonte: 15, percentual: "75.0" });
  assert.deepEqual(painel.revisao, { total: 20, revisados: 6, pendentes: 12, rejeitados: 2, percentual: "30.0" });
});

test("acervo vazio devolve percentuais null, nunca zero presumido", async () => {
  const painel = await servico(contagens()).consultar(ATOR, undefined);
  assert.ok(painel.cobertura_campos.every((c) => c.percentual === null));
  assert.equal(painel.unidades.percentual, null);
  assert.equal(painel.fonte.percentual, null);
  assert.equal(painel.revisao.percentual, null);
});

test("a baseline do painel é a de docs/metricas/baseline.json, sem valor inventado", async () => {
  const arquivo = JSON.parse(readFileSync("../docs/metricas/baseline.json", "utf8")) as typeof BASELINE;
  assert.deepEqual(BASELINE, { medido_em: arquivo.medido_em, metricas: arquivo.metricas });
  const painel = await servico(contagens()).consultar(ATOR, undefined);
  assert.deepEqual(painel.baseline, BASELINE);
});
