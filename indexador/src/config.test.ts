import assert from "node:assert/strict";
import { test } from "node:test";
import { lerArgumentos, lerConfig, prefixosColidem } from "./config";

const env = {
  DB_HOST: "postgres", DB_NAME: "traco", DB_USER: "traco", DB_PASSWORD: "senha-do-banco",
  MEILI_URL: "http://meili:7700", MEILI_INDEX_KEY: "chave-secreta",
};
const semArquivo = "/inexistente/meili_index_key";
const umaVez = ["--uma-vez"];

test("--uma-vez e --intervalo são exclusivos e um deles é obrigatório", () => {
  assert.deepEqual(lerArgumentos(["--uma-vez"]), { execucao: { tipo: "uma-vez" }, reindexar: false });
  assert.deepEqual(lerArgumentos(["--intervalo", "30"]).execucao, { tipo: "intervalo", segundos: 30 });
  assert.deepEqual(lerArgumentos(["--intervalo=5"]).execucao, { tipo: "intervalo", segundos: 5 });
  assert.throws(() => lerArgumentos([]), /exatamente um/);
  assert.throws(() => lerArgumentos(["--uma-vez", "--intervalo", "5"]), /exatamente um/);
  for (const ruim of [["--intervalo"], ["--intervalo", "0"], ["--intervalo", "abc"], ["--intervalo", "86401"], ["--intervalo", "-1"]]) {
    assert.throws(() => lerArgumentos(ruim), /--intervalo/, ruim.join(" "));
  }
  assert.throws(() => lerArgumentos(["--uma-vez", "--outra"]), /desconhecido/);
});

test("--reindexar só combina com --uma-vez", () => {
  assert.equal(lerArgumentos(["--uma-vez", "--reindexar"]).reindexar, true);
  assert.throws(() => lerArgumentos(["--intervalo", "5", "--reindexar"]), /--uma-vez/);
});

test("lê banco, Meilisearch e prefixo do ambiente, com padrões", () => {
  const c = lerConfig(umaVez, env, semArquivo);
  assert.deepEqual([c.modo, c.prefixo, c.meiliUrl, c.meiliTimeoutMs, c.meiliChave], ["ativo", "traco_itens", "http://meili:7700", 5000, "chave-secreta"]);
  assert.deepEqual(c.database, { host: "postgres", port: 5432, database: "traco", user: "traco", password: "senha-do-banco", max: 2 });
  assert.equal(lerConfig(umaVez, { ...env, MEILI_INDEX: "outro", DB_PORT: "6543", MEILI_TIMEOUT_MS: "9000" }, semArquivo).prefixo, "outro");
});

test("prefixo de homologação diferente do ativo liga a homologação; igual não liga", () => {
  assert.equal(lerConfig(umaVez, { ...env, INDEXADOR_PREFIXO: "traco_hml" }, semArquivo).modo, "homologacao");
  assert.equal(lerConfig(umaVez, { ...env, INDEXADOR_PREFIXO: "traco_itens" }, semArquivo).modo, "ativo");
  assert.throws(() => lerConfig(["--intervalo", "5"], { ...env, INDEXADOR_PREFIXO: "traco_hml" }, semArquivo), /só combina com --uma-vez/);
});

test("recusa prefixo inválido ou que colide com os índices ativos", () => {
  for (const prefixo of ["a b", "x/y", "traco_itens_textos"]) {
    assert.throws(() => lerConfig(umaVez, { ...env, INDEXADOR_PREFIXO: prefixo }, semArquivo), /INDEXADOR_PREFIXO/, prefixo);
  }
  assert.throws(() => lerConfig(umaVez, { ...env, MEILI_INDEX: "a b" }, semArquivo), /MEILI_INDEX/);
  assert.equal(prefixosColidem("traco_itens", "traco_itens_textos"), true);
  assert.equal(prefixosColidem("traco_hml", "traco_itens"), false);
});

test("exige as variáveis de banco, URL válida e chave de escrita", () => {
  const sem = (nome: keyof typeof env) => Object.fromEntries(Object.entries(env).filter(([chave]) => chave !== nome));
  for (const faltando of ["DB_HOST", "DB_NAME", "DB_USER", "DB_PASSWORD", "MEILI_URL", "MEILI_INDEX_KEY"] as const) {
    assert.throws(() => lerConfig(umaVez, sem(faltando), semArquivo), new RegExp(faltando), faltando);
  }
  assert.throws(() => lerConfig(umaVez, { ...env, MEILI_INDEX_KEY: "a b" }, semArquivo), /inválidos/);
  assert.throws(() => lerConfig(umaVez, { ...env, MEILI_URL: "ftp://x" }, semArquivo), /MEILI_URL/);
  assert.throws(() => lerConfig(umaVez, { ...env, MEILI_URL: "nao é url" }, semArquivo), /MEILI_URL/);
  assert.throws(() => lerConfig(umaVez, { ...env, DB_PORT: "0" }, semArquivo), /DB_PORT/);
});

test("nenhuma mensagem de erro contém a senha, a chave ou a URL com credenciais", () => {
  const segredos = ["senha-do-banco", "chave-secreta", "usuario:segredo"];
  const casos = [
    { ...env, MEILI_URL: "http://usuario:segredo@meili:7700" },
    { ...env, INDEXADOR_PREFIXO: "x y" },
    { ...env, DB_PORT: "senha-do-banco" },
    { ...env, MEILI_INDEX_KEY: "chave secreta" },
    { ...env, MEILI_TIMEOUT_MS: "chave-secreta" },
  ];
  for (const caso of casos) {
    try {
      lerConfig(umaVez, caso, semArquivo);
      assert.fail("deveria recusar");
    } catch (erro) {
      for (const segredo of segredos) assert.ok(!(erro as Error).message.includes(segredo), (erro as Error).message);
    }
  }
});
