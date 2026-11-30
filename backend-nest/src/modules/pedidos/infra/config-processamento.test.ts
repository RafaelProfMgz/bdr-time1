import assert from "node:assert/strict";
import { test } from "node:test";
import { lerConfigProcessamento } from "./config-processamento";

test("sem variáveis: sem URL e com os prazos padrão", () => {
  assert.deepEqual(lerConfigProcessamento({}), {
    url: undefined, timeoutTextoMs: 30_000, timeoutTranscricaoMs: 300_000,
  });
});

test("a URL termina em barra e os prazos são lidos", () => {
  const config = lerConfigProcessamento({
    PROCESSAMENTO_URL: "http://processamento:8002", PROCESSAMENTO_TIMEOUT_MS: "1000",
    PROCESSAMENTO_TRANSCRICAO_TIMEOUT_MS: "2000",
  });
  assert.deepEqual(config, { url: "http://processamento:8002/", timeoutTextoMs: 1000, timeoutTranscricaoMs: 2000 });
});

test("recusa URL com credencial, consulta ou protocolo errado e prazo inválido", () => {
  for (const url of ["ftp://x", "http://u:p@x", "http://x?a=1", "http://x#a", "não é url"]) {
    assert.throws(() => lerConfigProcessamento({ PROCESSAMENTO_URL: url }), /PROCESSAMENTO_URL/, url);
  }
  for (const valor of ["0", "abc", "-1", "1800001", "1.5"]) {
    assert.throws(() => lerConfigProcessamento({ PROCESSAMENTO_TIMEOUT_MS: valor }), /PROCESSAMENTO_TIMEOUT_MS/, valor);
  }
});
