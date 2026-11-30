import assert from "node:assert/strict";
import { test } from "node:test";
import { MONTAR_BUSCA } from "../domain/assistente";
import { IaErro } from "../domain/planejamento";
import { ModeloSemCliente, credencialBedrock, pedidoConverse } from "./modelo-linguagem";
import { numeroDoCampo } from "./planejamento-postgres";

const BEDROCK = { modelo: "m", regiao: "us-east-1", chaveId: "", segredo: "", token: "" };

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

test("credencial IAM do Bedrock tem precedência sobre a API key", () => {
  assert.equal(credencialBedrock(BEDROCK), undefined);
  assert.equal(credencialBedrock({ ...BEDROCK, token: "t" }), "token");
  assert.equal(credencialBedrock({ ...BEDROCK, token: "t", chaveId: "a", segredo: "b" }), "iam");
  assert.equal(credencialBedrock({ ...BEDROCK, chaveId: "a" }), undefined);
});

test("sem cliente do Bedrock toda chamada é IaErro, com ou sem credencial", async () => {
  await assert.rejects(new ModeloSemCliente(BEDROCK).conversar(), (e: Error) => e instanceof IaErro && /falta credencial/.test(e.message));
  await assert.rejects(new ModeloSemCliente({ ...BEDROCK, token: "t" }).conversar(), IaErro);
});

test("numeroDoCampo segue o numero_do_campo do legado", () => {
  const casos: [string | null, string | null][] = [
    [null, null], ["12.5", "12.5"], [" 1.234,50 ", "1234.50"], ["0", null], ["-3", null], ["abc", null], ["1e3", "1E+3"],
    ["0,001", "0.001"], ["Infinity", null], ["", null],
  ];
  for (const [entrada, esperado] of casos) assert.equal(numeroDoCampo(entrada), esperado, String(entrada));
});
