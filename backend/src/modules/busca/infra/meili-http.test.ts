import assert from "node:assert/strict";
import { test } from "node:test";
import { BuscaIndisponivel } from "../domain/busca";
import { readConfig } from "../../../infra/config/config";
import { criarMeiliHttp, MeiliHttp } from "./meili-http";

const config = () => ({ url: "http://meili:7700", chave: "chave-de-busca", prefixo: "traco_itens" });

function http(resposta: () => Response | Promise<Response>) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    return resposta();
  }) as unknown as typeof fetch;
  return { chamadas, fake };
}

test("envia POST com a chave de busca no índice certo de cada recurso", async () => {
  const { chamadas, fake } = http(() => Response.json({ hits: [] }));
  const meili = new MeiliHttp(config, 1000, fake);
  assert.deepEqual(await meili.buscar("itens", { q: "x" }), { hits: [] });
  for (const indice of ["textos", "obras", "orcamentos", "historico"] as const) await meili.buscar(indice, {});
  assert.deepEqual(chamadas.map(({ url }) => url), [
    "http://meili:7700/indexes/traco_itens/search",
    "http://meili:7700/indexes/traco_itens_textos/search",
    "http://meili:7700/indexes/traco_itens_obras/search",
    "http://meili:7700/indexes/traco_itens_orcamentos/search",
    "http://meili:7700/indexes/traco_itens_historico/search",
  ]);
  assert.equal(chamadas[0].init.method, "POST");
  assert.equal(chamadas[0].init.body, '{"q":"x"}');
  assert.deepEqual(chamadas[0].init.headers, { "Content-Type": "application/json", Authorization: "Bearer chave-de-busca" });
  assert.equal(chamadas[0].init.redirect, "error");
});

test("falha de rede, timeout, HTTP de erro e corpo inválido viram BuscaIndisponivel", async () => {
  const falhas: (() => Response | Promise<Response>)[] = [
    () => { throw new TypeError("fetch failed"); },
    () => { throw new DOMException("timeout", "TimeoutError"); },
    () => new Response("erro", { status: 500 }),
    () => new Response("{}", { status: 404 }),
    () => new Response("não é json", { status: 200 }),
    () => Response.json([1, 2]),
    () => Response.json("texto"),
  ];
  for (const falha of falhas) {
    await assert.rejects(new MeiliHttp(config, 1000, http(falha).fake).buscar("itens", {}), BuscaIndisponivel);
  }
});

test("estoura o tempo de uma dependência que não responde", async () => {
  const lento = ((_url: string, init: RequestInit) => new Promise<Response>((_, rejeitar) => {
    init.signal!.addEventListener("abort", () => rejeitar(init.signal!.reason));
  })) as unknown as typeof fetch;
  // AbortSignal.timeout não segura o event loop: um timer comum mantém o teste vivo até o abort.
  const vivo = setTimeout(() => undefined, 5000);
  try {
    await assert.rejects(new MeiliHttp(config, 20, lento).buscar("itens", {}), BuscaIndisponivel);
  } finally {
    clearTimeout(vivo);
  }
});

test("sem URL ou sem chave não chama o Meilisearch e indica indisponibilidade", async () => {
  for (const parcial of [{ url: undefined }, { chave: undefined }]) {
    const { chamadas, fake } = http(() => Response.json({ hits: [] }));
    await assert.rejects(new MeiliHttp(() => ({ ...config(), ...parcial }), 1000, fake).buscar("itens", {}), BuscaIndisponivel);
    assert.equal(chamadas.length, 0);
  }
});

const ENV = {
  APP_ENV: "local", FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099", DB_HOST: "postgres", DB_NAME: "traco", DB_USER: "dono",
  DB_APP_USER: "app", DB_APP_PASSWORD: "senha", MEILI_URL: "http://meili:7700",
};
const SEM_ARQUIVO = "/inexistente/meili_search_key";

test("criarMeiliHttp usa URL, chave, prefixo e prazo da configuração", async () => {
  const { chamadas, fake } = http(() => Response.json({ hits: [] }));
  const meili = criarMeiliHttp(readConfig({ ...ENV, MEILI_SEARCH_KEY: " segredo ", MEILI_INDEX: "outro" }, SEM_ARQUIVO), fake);
  await meili.buscar("itens", {});
  assert.equal(chamadas[0].url, "http://meili:7700/indexes/outro/search");
  assert.deepEqual(chamadas[0].init.headers, { "Content-Type": "application/json", Authorization: "Bearer segredo" });
  assert.equal(meili.timeout, 5000);
});

test("o módulo consulta o Meilisearch com 5 s, o prazo do legado, e não com DEPENDENCY_TIMEOUT_MS", () => {
  const config = readConfig({ ...ENV, DEPENDENCY_TIMEOUT_MS: "1500" }, SEM_ARQUIVO);
  assert.equal(config.timeout, 1500);
  assert.equal(criarMeiliHttp(config).timeout, 5000);
  assert.equal(criarMeiliHttp(readConfig({ ...ENV, MEILI_TIMEOUT_MS: "8000" }, SEM_ARQUIVO)).timeout, 8000);
});

test("inteiros além de 2^53 chegam como bigint, sem arredondar; os demais números não mudam", async () => {
  const corpo = '{"hits":[{"registro_id":9223372036854775807,"id":9007199254740993,"obra_id":4,"preco":1.5,"grande":1e300}],"estimatedTotalHits":12}';
  const { fake } = http(() => new Response(corpo, { status: 200 }));
  const resposta = await new MeiliHttp(config, 1000, fake).buscar("historico", {});
  assert.deepEqual(resposta, {
    hits: [{ registro_id: 9223372036854775807n, id: 9007199254740993n, obra_id: 4, preco: 1.5, grande: 1e300 }],
    estimatedTotalHits: 12,
  });
});
