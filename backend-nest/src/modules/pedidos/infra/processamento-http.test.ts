import assert from "node:assert/strict";
import { test } from "node:test";
import { ArquivoInvalido, ProcessamentoIndisponivel } from "../domain/pedido";
import { ProcessamentoHttp } from "./processamento-http";

const CONFIG = { url: "http://processamento:8002/", timeoutTextoMs: 1000, timeoutTranscricaoMs: 5000 };

type Chamada = { url: string; form: FormData; redirect?: string; sinal?: AbortSignal | null };

function http(resposta: () => Response | Promise<Response>) {
  const chamadas: Chamada[] = [];
  const falso = (async (url: URL | string, init?: RequestInit) => {
    chamadas.push({ url: String(url), form: init?.body as FormData, redirect: init?.redirect, sinal: init?.signal });
    return resposta();
  }) as typeof fetch;
  return { chamadas, cliente: new ProcessamentoHttp(CONFIG, falso) };
}

const json = (corpo: unknown, status = 200) => Response.json(corpo, { status });

test("texto envia o arquivo com a extensão e devolve o texto", async () => {
  const { chamadas, cliente } = http(() => json({ texto: "Silo" }));
  assert.deepEqual(await cliente.texto(".pdf", Buffer.from("conteudo")), { texto: "Silo" });
  const [chamada] = chamadas;
  assert.equal(chamada.url, "http://processamento:8002/v1/texto");
  assert.equal(chamada.redirect, "error");
  const arquivo = chamada.form.get("arquivo") as File;
  assert.equal(arquivo.name, "arquivo.pdf");
  assert.equal(await arquivo.text(), "conteudo");
  assert.ok(chamada.sinal);
});

test("transcrever envia o áudio no campo audio", async () => {
  const { chamadas, cliente } = http(() => json({ texto: "falado" }));
  assert.deepEqual(await cliente.transcrever(Buffer.from([1, 2, 3])), { texto: "falado" });
  assert.equal(chamadas[0].url, "http://processamento:8002/v1/transcricao");
  const audio = chamadas[0].form.get("audio") as File;
  assert.deepEqual(new Uint8Array(await audio.arrayBuffer()), new Uint8Array([1, 2, 3]));
});

test("422 com detail em texto vira ArquivoInvalido com a mesma mensagem", async () => {
  const { cliente } = http(() => json({ detail: "O arquivo está vazio." }, 422));
  await assert.rejects(cliente.texto(".txt", Buffer.from("x")), (erro) =>
    erro instanceof ArquivoInvalido && erro.message === "O arquivo está vazio.");
});

test("falhas e respostas fora do contrato são indisponibilidade", async () => {
  const casos: Array<() => Response | Promise<Response>> = [
    () => json({ detail: "boom" }, 500),
    () => json({ detail: "ocupado" }, 503),
    () => json({ detail: [{ type: "missing", loc: ["body", "arquivo"], msg: "Field required" }] }, 422),
    () => json({ detail: "x".repeat(501) }, 422),
    () => json({ detail: "" }, 422),
    () => json({ texto: 1 }),
    () => json({}),
    () => new Response("não é json"),
    () => new Response("x".repeat(262_145)),
    () => { throw new TypeError("fetch failed"); },
    () => { throw Object.assign(new Error("tempo"), { name: "TimeoutError" }); },
  ];
  for (const [indice, caso] of casos.entries()) {
    const { cliente } = http(caso);
    await assert.rejects(cliente.texto(".txt", Buffer.from("x")), ProcessamentoIndisponivel, `caso ${indice}`);
  }
});

test("sem URL configurada não chama ninguém", async () => {
  const chamadas: unknown[] = [];
  const cliente = new ProcessamentoHttp({ ...CONFIG, url: undefined }, (async () => { chamadas.push(1); return json({}); }) as typeof fetch);
  await assert.rejects(cliente.transcrever(Buffer.from("x")), ProcessamentoIndisponivel);
  assert.deepEqual(chamadas, []);
});

test("o prazo da chamada vem da configuração", async () => {
  const cliente = new ProcessamentoHttp({ ...CONFIG, timeoutTextoMs: 20 },
    ((_url: unknown, init?: RequestInit) => new Promise((_resolve, rejeitar) => {
      init?.signal?.addEventListener("abort", () => rejeitar(init.signal?.reason));
    })) as typeof fetch);
  // AbortSignal.timeout não segura o event loop: sem este timer o runner encerra antes do prazo.
  const mantemLoop = setInterval(() => undefined, 1000);
  try {
    await assert.rejects(cliente.texto(".txt", Buffer.from("x")), ProcessamentoIndisponivel);
  } finally {
    clearInterval(mantemLoop);
  }
});
