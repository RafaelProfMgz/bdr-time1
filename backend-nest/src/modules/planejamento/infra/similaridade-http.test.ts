import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { RankingIndisponivel, RankingNaoFinito, type AtributosRanking } from "../domain/planejamento";
import { lerConfigPlanejamento } from "./config-planejamento";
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

test("configuração do Planejar: padrões do legado e validação das variáveis", () => {
  assert.deepEqual(lerConfigPlanejamento({}), {
    similaridade: { url: undefined, timeoutMs: 5000, maxCorpoBytes: 1_048_576, maxRespostaBytes: 262_144 },
    bedrock: { modelo: "us.amazon.nova-2-lite-v1:0", regiao: "us-east-1", chaveId: "", segredo: "", token: "" },
  });
  const c = lerConfigPlanejamento({ SIMILARIDADE_URL: "http://similaridade.interno:8001", SIMILARIDADE_TIMEOUT_MS: "800", BEDROCK_MODELO: "m" });
  assert.equal(c.similaridade.url, "http://similaridade.interno:8001/");
  assert.equal(c.similaridade.timeoutMs, 800);
  assert.equal(c.bedrock.modelo, "m");
  assert.throws(() => lerConfigPlanejamento({ SIMILARIDADE_URL: "ftp://x" }));
  assert.throws(() => lerConfigPlanejamento({ SIMILARIDADE_URL: "http://u:p@x" }));
  assert.throws(() => lerConfigPlanejamento({ SIMILARIDADE_TIMEOUT_MS: "0" }));
});
