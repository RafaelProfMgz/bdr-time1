import assert from "node:assert/strict";
import { test } from "node:test";
import { MONTAR_BUSCA } from "../domain/assistente";
import { IaErro } from "../domain/planejamento";
import type { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { Segredo } from "../../../infra/config/segredo";
import { ModeloBedrock, credencialBedrock, criarClienteBedrock, pedidoConverse, type ClienteConverse } from "./modelo-linguagem";
import { numeroDoCampo } from "./planejamento-postgres";

test("pedido Converse igual ao do legado, com ferramenta forçada só quando pedida", () => {
  const mensagens = [{ role: "user", content: [{ text: "oi" }] }];
  assert.deepEqual(pedidoConverse("m", "sis", mensagens, [MONTAR_BUSCA], { forcar: "montar_busca", maxTokens: 500 }), {
    modelId: "m", system: [{ text: "sis" }], messages: mensagens,
    inferenceConfig: { maxTokens: 500, temperature: 0.2 },
    toolConfig: { tools: [{ toolSpec: MONTAR_BUSCA }], toolChoice: { tool: { name: "montar_busca" } } },
  });
  assert.deepEqual(pedidoConverse("m", "sis", mensagens, undefined, { forcar: "x", maxTokens: 1500 }), {
    modelId: "m", system: [{ text: "sis" }], messages: mensagens, inferenceConfig: { maxTokens: 1500, temperature: 0.2 },
  });
});

const segredo = (valor: string) => new Segredo(valor);
const sem = { bedrockModelo: "m", bedrockRegion: "us-east-1", bedrockAccessKeyId: undefined, bedrockSecretAccessKey: undefined, bedrockApiKey: undefined };

test("credencial IAM do Bedrock tem precedência sobre a API key", () => {
  assert.equal(credencialBedrock(sem), undefined);
  assert.equal(credencialBedrock({ ...sem, bedrockApiKey: segredo("t") }), "token");
  assert.equal(credencialBedrock({ ...sem, bedrockApiKey: segredo("t"), bedrockAccessKeyId: segredo("a"), bedrockSecretAccessKey: segredo("b") }), "iam");
  assert.equal(credencialBedrock({ ...sem, bedrockAccessKeyId: segredo("a") }), undefined);
});

test("sem credencial a chamada é IaErro e o SDK não é criado nem chamado", async () => {
  assert.equal(criarClienteBedrock(sem), undefined);
  await assert.rejects(new ModeloBedrock(sem).conversar("s", [], undefined, { maxTokens: 1 }), (e: Error) => e instanceof IaErro && /falta credencial/.test(e.message));
});

test("com credencial o SDK é criado sem chamada de rede, para IAM e para API key", () => {
  assert.ok(criarClienteBedrock({ ...sem, bedrockAccessKeyId: segredo("a"), bedrockSecretAccessKey: segredo("b") }));
  assert.ok(criarClienteBedrock({ ...sem, bedrockApiKey: segredo("t") }));
});

class ClienteFalso implements ClienteConverse {
  readonly chamadas: { entrada: unknown; sinal: AbortSignal }[] = [];
  constructor(private readonly resposta: () => Promise<Awaited<ReturnType<ClienteConverse["send"]>>>) {}
  send(comando: ConverseCommand, { abortSignal }: { abortSignal: AbortSignal }) {
    this.chamadas.push({ entrada: comando.input, sinal: abortSignal });
    return this.resposta();
  }
}

test("conversar envia o pedido do legado ao Converse e devolve mensagem e parada", async () => {
  const mensagem = { role: "assistant", content: [{ text: "ok" }] };
  const cliente = new ClienteFalso(async () => ({ output: { message: mensagem }, stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 2 } }));
  const modelo = new ModeloBedrock({ ...sem, bedrockModelo: "modelo-x" }, cliente);
  const mensagens = [{ role: "user", content: [{ text: "oi" }] }];
  const r = await modelo.conversar("sis", mensagens, [MONTAR_BUSCA], { forcar: "montar_busca", maxTokens: 500 });
  assert.deepEqual(r, { mensagem, parada: "end_turn" });
  assert.deepEqual(cliente.chamadas[0].entrada, pedidoConverse("modelo-x", "sis", mensagens, [MONTAR_BUSCA], { forcar: "montar_busca", maxTokens: 500 }));
  assert.equal(cliente.chamadas[0].sinal.aborted, false);
});

test("falha do SDK ou resposta sem mensagem é IaErro sem vazar o motivo", async () => {
  const falha = new ModeloBedrock(sem, new ClienteFalso(async () => { throw new Error("AccessDenied com segredo"); }));
  await assert.rejects(falha.conversar("s", [], undefined, { maxTokens: 1 }), (e: Error) => e instanceof IaErro && e.message === "Bedrock indisponível");
  const vazia = new ModeloBedrock(sem, new ClienteFalso(async () => ({ stopReason: "end_turn" })));
  await assert.rejects(vazia.conversar("s", [], undefined, { maxTokens: 1 }), IaErro);
});

test("numeroDoCampo segue o numero_do_campo do legado", () => {
  const casos: [string | null, string | null][] = [
    [null, null], ["12.5", "12.5"], [" 1.234,50 ", "1234.50"], ["0", null], ["-3", null], ["abc", null], ["1e3", "1E+3"],
    ["0,001", "0.001"], ["Infinity", null], ["", null],
  ];
  for (const [entrada, esperado] of casos) assert.equal(numeroDoCampo(entrada), esperado, String(entrada));
});
