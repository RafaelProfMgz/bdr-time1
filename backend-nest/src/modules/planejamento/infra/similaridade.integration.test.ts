import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { RankingNaoFinito, atributosDaObra, atributosDoPedido, type Chaves, type ObraReferencia } from "../domain/planejamento";
import { lerConfigPlanejamento } from "./config-planejamento";
import { SimilaridadeHttp } from "./similaridade-http";

// Integração com o serviço real: `cd services/similaridade && uv run uvicorn similaridade.main:app --port 8011`
// e `SIMILARIDADE_TESTE_URL=http://127.0.0.1:8011`.
const url = process.env.SIMILARIDADE_TESTE_URL;
const opcoes = { skip: url ? false : "defina SIMILARIDADE_TESTE_URL para rodar contra services/similaridade" };
const PASTA = "../docs/api/fixtures";

type Fixture = {
  pedido: Record<string, string | number | null>;
  candidatos: (ObraReferencia & { id_fixture: string })[];
  esperado: { ordem: string[]; resultados: { id_fixture: string; nota: number; diferencas: unknown[]; ausentes: string[] }[] };
};

function chaves(pedido: Fixture["pedido"]): Chaves {
  const texto = (v: string | number | null | undefined) => (v === null || v === undefined ? null : String(v));
  return {
    tipologia: String(pedido.tipologia), area: texto(pedido.area), capacidade: texto(pedido.capacidade),
    comprimento: texto(pedido.comprimento), largura: texto(pedido.largura), altura: texto(pedido.altura),
    fundacao: (pedido.fundacao as string | null) ?? null, uf: (pedido.uf as string | null) ?? null,
  };
}

const cliente = () => new SimilaridadeHttp({ ...lerConfigPlanejamento({}).similaridade, url: `${url}/`.replace(/\/\/$/, "/") });

for (const nome of readdirSync(PASTA).filter((n) => /^ranking-.*\.json$/.test(n)).sort()) {
  test(`serviço de similaridade reproduz ${nome}`, opcoes, async () => {
    const caso = JSON.parse(readFileSync(join(PASTA, nome), "utf8")) as Fixture;
    const resultados = await cliente().ranquear(atributosDoPedido(chaves(caso.pedido)), caso.candidatos.map(atributosDaObra));
    const porId = new Map(caso.candidatos.map((c) => [String(c.id), c.id_fixture]));
    assert.deepEqual(resultados.map((r) => ({
      id_fixture: porId.get(r.id), nota: r.similaridade, diferencas: r.comparados, ausentes: r.ausentes,
    })), caso.esperado.resultados);
  });
}

test("serviço de similaridade: saída não finita vira RankingNaoFinito", opcoes, async () => {
  const obra: ObraReferencia = {
    id: 1, nome: "x", tipologia: "Galpão", cidade: null, uf: null, ano: null, area_m2: "1.0", status: "aprovado",
    comprimento: null, largura: null, altura: null, capacidade: null, fundacao: null, arquivo: null,
  };
  const pedido: Chaves = { tipologia: "Galpão", area: "1e-310", capacidade: null, comprimento: null, largura: null, altura: null, fundacao: null, uf: null };
  await assert.rejects(cliente().ranquear(atributosDoPedido(pedido), [atributosDaObra(obra)]), RankingNaoFinito);
});
