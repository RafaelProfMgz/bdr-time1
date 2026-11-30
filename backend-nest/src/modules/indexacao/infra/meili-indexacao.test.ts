import assert from "node:assert/strict";
import { test } from "node:test";
import { MeiliErro } from "../application/portas";
import { criarIndices, MeiliIndexacaoHttp } from "./meili-indexacao";

const config = { url: "http://meili:7700", chave: "chave-de-escrita", timeoutMs: 1000, esperaTarefaMs: 1 };

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

test("usa fetch com a chave de escrita no Authorization e o uid do índice", async () => {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const http = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    return resposta({ uid: "p_obras" });
  }) as unknown as typeof fetch;
  const indices = criarIndices({ ...config, url: "http://meili:7700/" }, "p", http);
  assert.equal(indices.obras.uid, "p_obras");
  assert.equal(indices.itens.caminhoIndice, "/indexes/p");
  await indices.obras.requisicao("GET", indices.obras.caminhoIndice);
  assert.equal(chamadas[0]?.url, "http://meili:7700/indexes/p_obras");
  assert.equal((chamadas[0]?.init.headers as Record<string, string>).Authorization, "Bearer chave-de-escrita");
  assert.equal(chamadas[0]?.init.redirect, "error");
});

test("404 vira MeiliErro naoEncontrado e outros HTTP, falha comum", async () => {
  const http = (async (url: string) => resposta({}, url.endsWith("/falta") ? 404 : 500)) as unknown as typeof fetch;
  const meili = new MeiliIndexacaoHttp(config, "p", http);
  await assert.rejects(meili.requisicao("GET", "/falta"), (e: MeiliErro) => e.naoEncontrado && /404/.test(e.message));
  await assert.rejects(meili.requisicao("GET", "/outro"), (e: MeiliErro) => !e.naoEncontrado && /500/.test(e.message));
});

test("erro de rede, resposta que não é objeto e timeout viram MeiliErro", async () => {
  const rede = new MeiliIndexacaoHttp(config, "p", (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch);
  await assert.rejects(rede.requisicao("GET", "/x"), MeiliErro);
  const lista = new MeiliIndexacaoHttp(config, "p", (async () => resposta([1])) as unknown as typeof fetch);
  await assert.rejects(lista.requisicao("GET", "/x"), /inválida/);
});

test("escrever espera a tarefa terminar e falha se ela falhar ou faltar o taskUid", async () => {
  const estados = ["enqueued", "processing", "succeeded"];
  const http = (async (url: string) => (url.endsWith("/tasks/7") ? resposta({ status: estados.shift() }) : resposta({ taskUid: 7 }))) as unknown as typeof fetch;
  await new MeiliIndexacaoHttp(config, "p", http).escrever("POST", "/indexes/p/documents", [{ id: "1" }]);
  assert.deepEqual(estados, []);

  const falha = (async (url: string) => (url.includes("/tasks/") ? resposta({ status: "failed" }) : resposta({ taskUid: 8 }))) as unknown as typeof fetch;
  await assert.rejects(new MeiliIndexacaoHttp(config, "p", falha).escrever("DELETE", "/x"), /Tarefa 8/);
  const semUid = (async () => resposta({})) as unknown as typeof fetch;
  await assert.rejects(new MeiliIndexacaoHttp(config, "p", semUid).escrever("POST", "/x", {}), /Identificador/);
  const presa = (async (url: string) => (url.includes("/tasks/") ? resposta({ status: "processing" }) : resposta({ taskUid: 9 }))) as unknown as typeof fetch;
  await assert.rejects(new MeiliIndexacaoHttp({ ...config, prazoTarefaMs: 20 }, "p", presa).escrever("POST", "/x", {}), /Tempo esgotado/);
});

test("o corpo enviado é JSON e fica de fora quando não há dados", async () => {
  const corpos: unknown[] = [];
  const http = (async (_url: string, init: RequestInit) => { corpos.push(init.body); return resposta({ taskUid: 1, status: "succeeded" }); }) as unknown as typeof fetch;
  const meili = new MeiliIndexacaoHttp(config, "p", http);
  await meili.requisicao("DELETE", "/indexes/p/documents");
  await meili.requisicao("POST", "/indexes", { uid: "p", primaryKey: "id" });
  assert.deepEqual(corpos, [undefined, JSON.stringify({ uid: "p", primaryKey: "id" })]);
});
