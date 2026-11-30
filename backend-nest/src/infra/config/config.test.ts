import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readConfig } from "./config";

const env = {
  APP_ENV: "local",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  DB_HOST: "127.0.0.1",
  DB_NAME: "traco",
  DB_APP_USER: "traco_app",
  DB_APP_PASSWORD: "local",
};

function withKeyFile(content: string, run: (file: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), "traco-meili-"));
  const file = join(dir, "meili_search_key");
  writeFileSync(file, content);
  try {
    run(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const missingFile = join(tmpdir(), "traco-meili-inexistente", "meili_search_key");

test("Meilisearch usa os padrões do legado sem variáveis", () => {
  const config = readConfig(env, missingFile);
  assert.equal(config.meiliSearchKey, undefined);
  assert.equal(config.meiliIndexPrefix, "traco_itens");
  assert.equal(config.meiliTimeoutMs, 5000);
  assert.equal(config.timeout, 1500);
});

test("chave de busca vem de MEILI_SEARCH_KEY ou do arquivo, com prioridade para a variável", () => {
  assert.equal(readConfig({ ...env, MEILI_SEARCH_KEY: " chave-env " }, missingFile).meiliSearchKey, "chave-env");
  withKeyFile("chave-arquivo\n", (file) => {
    assert.equal(readConfig(env, file).meiliSearchKey, "chave-arquivo");
    assert.equal(readConfig({ ...env, MEILI_SEARCH_KEY: "   " }, file).meiliSearchKey, "chave-arquivo");
    assert.equal(readConfig({ ...env, MEILI_SEARCH_KEY: "chave-env" }, file).meiliSearchKey, "chave-env");
  });
  withKeyFile("\n", (file) => assert.equal(readConfig(env, file).meiliSearchKey, undefined));
});

test("erros de configuração do Meilisearch não expõem a chave", () => {
  const secret = "segredo\nde-teste";
  assert.throws(
    () => readConfig({ ...env, MEILI_SEARCH_KEY: secret }, missingFile),
    (error: Error) => /caracteres inválidos/.test(error.message) && !error.message.includes("segredo"),
  );
  withKeyFile("segredo\u0000", (file) => assert.throws(
    () => readConfig(env, file),
    (error: Error) => !error.message.includes("segredo"),
  ));
  assert.throws(
    () => readConfig(env, tmpdir()),
    (error: Error) => /ler o arquivo da chave/.test(error.message),
  );
});

test("prefixo do índice segue o padrão do legado", () => {
  assert.equal(readConfig({ ...env, MEILI_INDEX: "traco_hml-1" }, missingFile).meiliIndexPrefix, "traco_hml-1");
  for (const value of ["", "a b", "a/b", "índice", "a.b"]) {
    assert.throws(() => readConfig({ ...env, MEILI_INDEX: value }, missingFile), /MEILI_INDEX/);
  }
});

test("timeouts por dependência são independentes", () => {
  const config = readConfig({ ...env, MEILI_TIMEOUT_MS: "8000", DEPENDENCY_TIMEOUT_MS: "2000" }, missingFile);
  assert.equal(config.meiliTimeoutMs, 8000);
  assert.equal(config.timeout, 2000);
  for (const value of ["0", "30001", "5s", "-1", ""]) {
    assert.throws(() => readConfig({ ...env, MEILI_TIMEOUT_MS: value }, missingFile), /MEILI_TIMEOUT_MS/);
  }
});

test("limite do corpo HTTP tem padrão de 5 MiB e aceita HTTP_MAX_CORPO_BYTES válido", () => {
  assert.equal(readConfig(env, missingFile).httpMaxCorpoBytes, 5 * 1024 * 1024);
  assert.equal(readConfig({ ...env, HTTP_MAX_CORPO_BYTES: "1048576" }, missingFile).httpMaxCorpoBytes, 1048576);
  for (const value of ["0", "-1", "5MB", "", "67108865"]) {
    assert.throws(() => readConfig({ ...env, HTTP_MAX_CORPO_BYTES: value }, missingFile), /HTTP_MAX_CORPO_BYTES/);
  }
});
