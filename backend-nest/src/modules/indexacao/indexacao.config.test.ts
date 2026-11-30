import assert from "node:assert/strict";
import { test } from "node:test";
import { indexadorAtivo, lerConfigIndexacao, prefixosColidem } from "./indexacao.config";

const base = {
  meiliUrl: "http://meili:7700", meiliIndexPrefix: "traco_itens", meiliTimeoutMs: 5000,
  database: { host: "postgres", port: 5432, database: "traco", user: "traco_app", password: "x", max: 5 },
};
const env = { DB_USER: "traco", DB_PASSWORD: "dono", MEILI_INDEX_KEY: "chave" };
const semArquivo = "/inexistente/meili_index_key";

test("desligado por padrão e só aceita true ou false", () => {
  assert.equal(indexadorAtivo({}), false);
  assert.equal(indexadorAtivo({ INDEXADOR_NEST_ATIVO: "false" }), false);
  assert.equal(indexadorAtivo({ INDEXADOR_NEST_ATIVO: "TRUE" }), true);
  assert.throws(() => indexadorAtivo({ INDEXADOR_NEST_ATIVO: "1" }), /true ou false/);
});

test("usa URL, prefixo e prazo da config da aplicação e o papel dono do banco", () => {
  const c = lerConfigIndexacao(base, env, semArquivo);
  assert.deepEqual([c.modo, c.comando, c.prefixo, c.meiliUrl, c.meiliTimeoutMs], ["ativo", "continuo", "traco_itens", base.meiliUrl, 5000]);
  assert.deepEqual([c.database.user, c.database.password, c.database.host, c.database.database], ["traco", "dono", "postgres", "traco"]);
});

test("prefixo diferente liga a homologação e prefixo igual ao ativo não", () => {
  assert.equal(lerConfigIndexacao(base, { ...env, INDEXADOR_NEST_PREFIXO: "traco_hml" }, semArquivo).modo, "homologacao");
  assert.equal(lerConfigIndexacao(base, { ...env, INDEXADOR_NEST_PREFIXO: "traco_itens" }, semArquivo).modo, "ativo");
});

test("recusa prefixo inválido ou que colide com os índices ativos", () => {
  for (const prefixo of ["a b", "x/y", "traco_itens_textos"]) {
    assert.throws(() => lerConfigIndexacao(base, { ...env, INDEXADOR_NEST_PREFIXO: prefixo }, semArquivo), /INDEXADOR_NEST_PREFIXO/, prefixo);
  }
  assert.equal(prefixosColidem("traco_itens", "traco_itens_textos"), true);
  assert.equal(prefixosColidem("traco_hml", "traco_itens"), false);
});

test("exige MEILI_URL, chave de escrita e papel dono diferente do de runtime", () => {
  assert.throws(() => lerConfigIndexacao({ ...base, meiliUrl: undefined }, env, semArquivo), /MEILI_URL/);
  assert.throws(() => lerConfigIndexacao(base, { DB_USER: "traco", DB_PASSWORD: "x" }, semArquivo), /MEILI_INDEX_KEY/);
  assert.throws(() => lerConfigIndexacao(base, { MEILI_INDEX_KEY: "k" }, semArquivo), /INDEXADOR_DB_USER/);
  assert.throws(() => lerConfigIndexacao(base, { ...env, DB_USER: "traco_app" }, semArquivo), /papel dono/);
  assert.throws(() => lerConfigIndexacao(base, { ...env, MEILI_INDEX_KEY: "a b" }, semArquivo), /inválidos/);
  assert.throws(() => lerConfigIndexacao(base, { ...env, INDEXADOR_NEST_COMANDO: "apagar" }, semArquivo), /INDEXADOR_NEST_COMANDO/);
});
