import assert from "node:assert/strict";
import { test } from "node:test";
import { ProcessamentoIndisponivel } from "./erros";
import { ArquivoRecusado, ProcessamentoHttp } from "./processamento";

const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

test("envia o arquivo ao serviço privado com nome genérico e devolve o texto", async () => {
  let chamada: { url: string; nome: string } | undefined;
  const http = (async (url: URL, init: RequestInit) => {
    const campo = (init.body as FormData).get("arquivo") as File;
    chamada = { url: String(url), nome: campo.name };
    return resposta({ texto: "conteúdo" });
  }) as unknown as typeof fetch;
  const cliente = new ProcessamentoHttp({ url: "http://processamento:8002/", timeoutMs: 1000 }, http);
  assert.equal(await cliente.texto(".pdf", Buffer.from("x")), "conteúdo");
  assert.deepEqual(chamada, { url: "http://processamento:8002/v1/texto", nome: "arquivo.pdf" });
});

test("422 vira recusa com a mensagem do serviço; demais falhas viram indisponibilidade", async () => {
  const com = (r: () => Promise<Response>) => new ProcessamentoHttp({ url: "http://p/", timeoutMs: 1000 }, r as unknown as typeof fetch);
  await assert.rejects(com(async () => resposta({ detail: "Não consegui abrir o PDF." }, 422)).texto(".pdf", Buffer.from("x")), ArquivoRecusado);
  await assert.rejects(com(async () => resposta({ detail: [] }, 422)).texto(".pdf", Buffer.from("x")), ProcessamentoIndisponivel);
  await assert.rejects(com(async () => resposta({}, 500)).texto(".pdf", Buffer.from("x")), ProcessamentoIndisponivel);
  await assert.rejects(com(async () => resposta({ fora: 1 })).texto(".pdf", Buffer.from("x")), ProcessamentoIndisponivel);
  await assert.rejects(com(async () => { throw new TypeError("fetch failed"); }).texto(".pdf", Buffer.from("x")), ProcessamentoIndisponivel);
  await assert.rejects(new ProcessamentoHttp({ url: undefined, timeoutMs: 1000 }).texto(".pdf", Buffer.from("x")), ProcessamentoIndisponivel);
});

test("arquivo acima de 10 MB é recusado sem chamar o serviço", async () => {
  let chamou = false;
  const http = (async () => { chamou = true; return resposta({ texto: "x" }); }) as unknown as typeof fetch;
  const cliente = new ProcessamentoHttp({ url: "http://p/", timeoutMs: 1000 }, http);
  await assert.rejects(cliente.texto(".pdf", Buffer.alloc(10 * 1024 * 1024 + 1)), ArquivoRecusado);
  assert.equal(chamou, false);
});
