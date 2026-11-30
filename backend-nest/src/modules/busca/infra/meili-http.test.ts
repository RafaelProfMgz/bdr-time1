import assert from "node:assert/strict";
import { test } from "node:test";
import { BuscaIndisponivel } from "../domain/busca";
import { MeiliHttp } from "./meili-http";
import { lerMeiliConfig } from "./meili-config";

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

test("lerMeiliConfig usa a URL da configuração, a chave do ambiente e o prefixo padrão", () => {
  const ler = lerMeiliConfig({ meiliUrl: "http://meili:7700/" }, { MEILI_SEARCH_KEY: " segredo " });
  assert.deepEqual(ler(), { url: "http://meili:7700", chave: "segredo", prefixo: "traco_itens" });
  assert.equal(lerMeiliConfig({ meiliUrl: undefined }, { MEILI_INDEX: "outro", MEILI_SECRETS_DIR: "/inexistente" })().chave, undefined);
  assert.equal(lerMeiliConfig({ meiliUrl: undefined }, { MEILI_INDEX: "outro" })().prefixo, "outro");
  assert.throws(() => lerMeiliConfig({ meiliUrl: undefined }, { MEILI_INDEX: "a/b" }));
});
