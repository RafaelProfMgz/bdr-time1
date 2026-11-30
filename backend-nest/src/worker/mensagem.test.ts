import assert from "node:assert/strict";
import test from "node:test";
import { criarHandlers, processarMensagem } from "./mensagem";

function preparar() {
  const registros: string[] = [];
  return { registros, handlers: criarHandlers((texto) => registros.push(texto)) };
}

test("processar_documento só registra o recebimento", async () => {
  const { registros, handlers } = preparar();
  await processarMensagem(JSON.stringify({ tipo: "processar_documento", payload: { documento_id: "d-1" } }), handlers);
  assert.deepEqual(registros, ["Documento recebido para extração: d-1"]);
});

test("payload ausente ou sem documento_id registra None, como o legado", async () => {
  const { registros, handlers } = preparar();
  await processarMensagem('{"tipo":"processar_documento"}', handlers);
  await processarMensagem('{"tipo":"processar_documento","payload":{}}', handlers);
  assert.deepEqual(registros, Array(2).fill("Documento recebido para extração: None"));
});

test("reentrega repete o mesmo efeito sem estado acumulado", async () => {
  const { registros, handlers } = preparar();
  const corpo = JSON.stringify({ tipo: "processar_documento", payload: { documento_id: 7 } });
  await processarMensagem(corpo, handlers);
  await processarMensagem(corpo, handlers);
  assert.deepEqual(registros, Array(2).fill("Documento recebido para extração: 7"));
});

test("rejeita JSON inválido, tipo desconhecido e formatos fora do contrato", async () => {
  const { registros, handlers } = preparar();
  for (const corpo of [
    "", "{", "[]", "null", "{}", '{"tipo":5}', '{"tipo":"constructor"}', '{"tipo":"__proto__"}',
    '{"tipo":"outro","payload":{}}', '{"tipo":"processar_documento","payload":null}',
    '{"tipo":"processar_documento","payload":[]}',
  ]) {
    await assert.rejects(processarMensagem(corpo, handlers), Error, corpo);
  }
  assert.deepEqual(registros, []);
});
