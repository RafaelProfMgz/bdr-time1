import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { RankingIndisponivel, RankingNaoFinito, type AtributosRanking } from "../domain/planejamento";
import { SimilaridadeHttp } from "./similaridade-http";

type Tratador = (corpo: string, req: IncomingMessage, res: ServerResponse) => void;

async function servidor(tratar: Tratador) {
  const server = createServer((req, res) => {
    const partes: Buffer[] = [];
    req.on("data", (p: Buffer) => partes.push(p));
    req.on("end", () => tratar(Buffer.concat(partes).toString("utf8"), req, res));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/`, fechar: () => new Promise<void>((ok) => server.close(() => ok())) };
}

const json = (res: ServerResponse, status: number, corpo: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(corpo));
};

const CHAVES: AtributosRanking = { tipologia: "Galpão", area: 4800, capacidade: null, comprimento: null, largura: null, altura: null, fundacao: null, uf: "SP" };
const CANDIDATOS = [{ ...CHAVES, id: "7", area: 5000 }];
const config = (url: string, extra = {}) => ({ url, timeoutMs: 500, maxCorpoBytes: 10_000, maxRespostaBytes: 10_000, ...extra });

test("ranquear envia o contrato v1 e devolve os resultados na ordem do serviço", async (t) => {
  let recebido: { caminho?: string; corpo?: unknown; tipo?: string } = {};
  const s = await servidor((corpo, req, res) => {
    recebido = { caminho: req.url, corpo: JSON.parse(corpo), tipo: req.headers["content-type"] };
    json(res, 200, { versao_algoritmo: "semelhanca-1", resultados: [
      { id: "7", similaridade: 71, comparados: [{ campo: "Área construída", diferenca_pct: 4.166666666666666 }], ausentes: ["Tipo de fundação"] },
    ] });
  });
  t.after(s.fechar);
  const r = await new SimilaridadeHttp(config(s.url)).ranquear(CHAVES, CANDIDATOS);
  assert.deepEqual(recebido, { caminho: "/v1/ranquear", corpo: { chaves: CHAVES, candidatos: CANDIDATOS }, tipo: "application/json" });
  assert.deepEqual(r, [{ id: "7", similaridade: 71, comparados: [{ campo: "Área construída", diferenca_pct: 4.166666666666666 }], ausentes: ["Tipo de fundação"] }]);
});

test("ranking vazio do serviço é lista vazia", async (t) => {
  const s = await servidor((_, __, res) => json(res, 200, { versao_algoritmo: "semelhanca-1", resultados: [] }));
  t.after(s.fechar);
  assert.deepEqual(await new SimilaridadeHttp(config(s.url)).ranquear(CHAVES, CANDIDATOS), []);
});

test("422 de entrada sem saída finita vira RankingNaoFinito; outro 422 e 503 são indisponibilidade", async (t) => {
  let resposta: [number, unknown] = [422, { detail: [{ type: "value_error", loc: ["body"], msg: "Value error, entrada sem saída numérica válida: a distância do candidato '7' não é finita" }] }];
  const s = await servidor((_, __, res) => json(res, ...resposta));
  t.after(s.fechar);
  const cliente = new SimilaridadeHttp(config(s.url));
  await assert.rejects(cliente.ranquear(CHAVES, CANDIDATOS), RankingNaoFinito);
  resposta = [422, { detail: [{ type: "too_long", loc: ["body", "candidatos"], msg: "List should have at most 1000 items" }] }];
  await assert.rejects(cliente.ranquear(CHAVES, CANDIDATOS), RankingIndisponivel);
  resposta = [503, { detail: "Serviço de similaridade ocupado." }];
  await assert.rejects(cliente.ranquear(CHAVES, CANDIDATOS), RankingIndisponivel);
  resposta = [200, { versao_algoritmo: "x", resultados: [{ id: "7", similaridade: 101, comparados: [], ausentes: [] }] }];
  await assert.rejects(cliente.ranquear(CHAVES, CANDIDATOS), RankingIndisponivel);
  resposta = [200, { resultados: [] }];
  await assert.rejects(cliente.ranquear(CHAVES, CANDIDATOS), RankingIndisponivel);
});

test("422 por valor recusado pelo contrato (medida ou texto) é erro de validação, não indisponibilidade", async (t) => {
  const recusas = [
    { type: "less_than_equal", loc: ["body", "candidatos", 0, "area"], msg: "Input should be less than or equal to 1000000000000000", ctx: { le: 1e15 } },
    { type: "string_too_long", loc: ["body", "candidatos", 0, "fundacao"], msg: "String should have at most 255 characters", ctx: { max_length: 255 } },
  ];
  const s = await servidor((_, __, res) => json(res, 422, { detail: recusas }));
  t.after(s.fechar);
  await assert.rejects(new SimilaridadeHttp(config(s.url)).ranquear(CHAVES, CANDIDATOS), RankingNaoFinito);
});

test("medida acima de 1e15 e texto acima de 255 chegam ao serviço dentro do contrato", async (t) => {
  let recebido: { candidatos: { area: number; fundacao: string }[] } | undefined;
  const s = await servidor((corpo, _, res) => { recebido = JSON.parse(corpo); json(res, 200, { versao_algoritmo: "x", resultados: [] }); });
  t.after(s.fechar);
  const grandes = [{ ...CANDIDATOS[0], area: 4e20, fundacao: `Radier ${"liso ".repeat(80)}` }];
  await new SimilaridadeHttp(config(s.url, { maxCorpoBytes: 100_000 })).ranquear({ ...CHAVES, fundacao: "Radier" }, grandes);
  assert.ok(recebido && Math.abs(recebido.candidatos[0].area) <= 1e15 && recebido.candidatos[0].fundacao.length <= 255);
});

test("timeout, resposta grande, corpo grande, serviço fora do ar e URL ausente são indisponibilidade", async (t) => {
  const lento = await servidor((_, __, res) => setTimeout(() => json(res, 200, { versao_algoritmo: "x", resultados: [] }), 2000));
  t.after(lento.fechar);
  const inicio = performance.now();
  await assert.rejects(new SimilaridadeHttp(config(lento.url, { timeoutMs: 100 })).ranquear(CHAVES, CANDIDATOS), RankingIndisponivel);
  assert.ok(performance.now() - inicio < 1500);

  const grande = await servidor((_, __, res) => json(res, 200, { versao_algoritmo: "x".repeat(20_000), resultados: [] }));
  t.after(grande.fechar);
  await assert.rejects(new SimilaridadeHttp(config(grande.url)).ranquear(CHAVES, CANDIDATOS), RankingIndisponivel);

  let chamado = false;
  const qualquer = await servidor((_, __, res) => { chamado = true; json(res, 200, { versao_algoritmo: "x", resultados: [] }); });
  t.after(qualquer.fechar);
  await assert.rejects(new SimilaridadeHttp(config(qualquer.url, { maxCorpoBytes: 50 })).ranquear(CHAVES, CANDIDATOS), RankingIndisponivel);
  assert.equal(chamado, false);

  await assert.rejects(new SimilaridadeHttp(config("http://127.0.0.1:9/")).ranquear(CHAVES, CANDIDATOS), RankingIndisponivel);
  await assert.rejects(new SimilaridadeHttp({ ...config(""), url: undefined }).ranquear(CHAVES, CANDIDATOS), RankingIndisponivel);
});
