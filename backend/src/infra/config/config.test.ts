import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { inspect } from "node:util";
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

test("similaridade e Bedrock usam os padrões do legado sem variáveis", () => {
  const config = readConfig(env, missingFile);
  assert.equal(config.similaridadeUrl, undefined);
  assert.equal(config.similaridadeTimeoutMs, 5000);
  assert.equal(config.similaridadeMaxCorpoBytes, 1_048_576);
  assert.equal(config.similaridadeMaxRespostaBytes, 262_144);
  assert.equal(config.bedrockModelo, "us.amazon.nova-2-lite-v1:0");
  assert.equal(config.bedrockRegion, "us-east-1");
  assert.equal(config.bedrockAccessKeyId, undefined);
  assert.equal(config.bedrockSecretAccessKey, undefined);
  assert.equal(config.bedrockApiKey, undefined);
});

test("SIMILARIDADE_URL é normalizada e recusa credenciais, consulta e esquema alheio", () => {
  assert.equal(readConfig({ ...env, SIMILARIDADE_URL: " http://similaridade:8001 " }, missingFile).similaridadeUrl,
    "http://similaridade:8001/");
  assert.equal(readConfig({ ...env, SIMILARIDADE_URL: "   " }, missingFile).similaridadeUrl, undefined);
  for (const value of ["similaridade", "ftp://similaridade", "http://u:p@similaridade", "http://similaridade/?a=1", "http://similaridade/#x"]) {
    assert.throws(() => readConfig({ ...env, SIMILARIDADE_URL: value }, missingFile), /SIMILARIDADE_URL/, value);
  }
});

test("limites da similaridade são inteiros dentro da faixa", () => {
  const config = readConfig({
    ...env, SIMILARIDADE_TIMEOUT_MS: "9000", SIMILARIDADE_MAX_CORPO_BYTES: "2048", SIMILARIDADE_MAX_RESPOSTA_BYTES: "4096",
  }, missingFile);
  assert.deepEqual(
    [config.similaridadeTimeoutMs, config.similaridadeMaxCorpoBytes, config.similaridadeMaxRespostaBytes],
    [9000, 2048, 4096],
  );
  const faixas: [string, string][] = [
    ["SIMILARIDADE_TIMEOUT_MS", "60001"], ["SIMILARIDADE_MAX_CORPO_BYTES", "16777217"],
    ["SIMILARIDADE_MAX_RESPOSTA_BYTES", "0"], ["SIMILARIDADE_TIMEOUT_MS", "5s"],
  ];
  for (const [name, value] of faixas) {
    assert.throws(() => readConfig({ ...env, [name]: value }, missingFile), new RegExp(name), name);
  }
});

test("modelo e região do Bedrock são validados", () => {
  const config = readConfig({ ...env, BEDROCK_MODELO: "us.amazon.nova-pro-v1:0", BEDROCK_REGION: "sa-east-1" }, missingFile);
  assert.equal(config.bedrockModelo, "us.amazon.nova-pro-v1:0");
  assert.equal(config.bedrockRegion, "sa-east-1");
  assert.equal(readConfig({ ...env, BEDROCK_MODELO: "  ", BEDROCK_REGION: "" }, missingFile).bedrockRegion, "us-east-1");
  assert.throws(() => readConfig({ ...env, BEDROCK_REGION: "Brasil" }, missingFile), /BEDROCK_REGION/);
  assert.throws(() => readConfig({ ...env, BEDROCK_MODELO: "modelo com espaço" }, missingFile), /BEDROCK_MODELO/);
});

test("credenciais do Bedrock ficam opcionais, são recortadas e nunca aparecem em texto, JSON ou inspect", () => {
  const config = readConfig({
    ...env,
    BEDROCK_AWS_ACCESS_KEY_ID: " id-bedrock-teste ",
    BEDROCK_AWS_SECRET_ACCESS_KEY: "segredo-bedrock-teste",
    AWS_BEDROCK_KEY: "token-bedrock-teste",
  }, missingFile);
  assert.equal(config.bedrockAccessKeyId?.revelar(), "id-bedrock-teste");
  assert.equal(config.bedrockSecretAccessKey?.revelar(), "segredo-bedrock-teste");
  assert.equal(config.bedrockApiKey?.revelar(), "token-bedrock-teste");
  const exposicoes = [
    JSON.stringify(config), inspect(config, { depth: null }), String(config.bedrockApiKey),
    `${config.bedrockSecretAccessKey}`, JSON.stringify({ config }),
  ].join("\n");
  for (const segredo of ["id-bedrock-teste", "segredo-bedrock-teste", "token-bedrock-teste"]) {
    assert.ok(!exposicoes.includes(segredo), segredo);
  }
});

test("credencial inválida do Bedrock falha sem citar o valor", () => {
  const segredo = "segredo\ncom-quebra";
  for (const name of ["BEDROCK_AWS_ACCESS_KEY_ID", "BEDROCK_AWS_SECRET_ACCESS_KEY", "AWS_BEDROCK_KEY"]) {
    assert.throws(
      () => readConfig({ ...env, [name]: segredo }, missingFile),
      (error: Error) => error.message.includes(name) && !error.message.includes("segredo") && !error.message.includes("quebra"),
      name,
    );
  }
});

test("processamento e endpoint público do S3 usam os padrões dos módulos sem variáveis", () => {
  const config = readConfig(env, missingFile);
  assert.equal(config.processamentoUrl, undefined);
  assert.equal(config.processamentoTimeoutMs, 30_000);
  assert.equal(config.s3EndpointPublico, undefined);
});

test("PROCESSAMENTO_URL é normalizada e recusa credenciais, consulta e esquema alheio", () => {
  assert.equal(readConfig({ ...env, PROCESSAMENTO_URL: " http://processamento:8002 " }, missingFile).processamentoUrl,
    "http://processamento:8002/");
  assert.equal(readConfig({ ...env, PROCESSAMENTO_URL: "   " }, missingFile).processamentoUrl, undefined);
  for (const value of ["processamento", "ftp://processamento", "http://u:p@processamento", "http://processamento/?a=1", "http://processamento/#x"]) {
    assert.throws(() => readConfig({ ...env, PROCESSAMENTO_URL: value }, missingFile), /PROCESSAMENTO_URL/, value);
  }
});

test("prazos do processamento são inteiros dentro da faixa", () => {
  assert.equal(readConfig({ ...env, PROCESSAMENTO_TIMEOUT_MS: "9000" }, missingFile).processamentoTimeoutMs, 9000);
  for (const value of ["0", "1800001", "5s", ""]) {
    assert.throws(() => readConfig({ ...env, PROCESSAMENTO_TIMEOUT_MS: value }, missingFile), /PROCESSAMENTO_TIMEOUT_MS/, value);
  }
});

test("Transcribe usa a região da AWS, depois a do Bedrock, e valida região e prazo", () => {
  const padrao = readConfig(env, missingFile);
  assert.deepEqual([padrao.transcribeRegion, padrao.transcribeTimeoutMs], ["us-east-1", 330_000]);
  assert.equal(readConfig({ ...env, BEDROCK_REGION: "sa-east-1" }, missingFile).transcribeRegion, "sa-east-1");
  assert.equal(readConfig({ ...env, BEDROCK_REGION: "sa-east-1", AWS_REGION: "us-west-2" }, missingFile).transcribeRegion, "us-west-2");
  const propria = readConfig({
    ...env, AWS_REGION: "us-west-2", TRANSCRIBE_REGION: " eu-west-1 ", TRANSCRIBE_TIMEOUT_MS: "30000",
  }, missingFile);
  assert.deepEqual([propria.transcribeRegion, propria.transcribeTimeoutMs], ["eu-west-1", 30_000]);
  assert.equal(readConfig({ ...env, TRANSCRIBE_REGION: "  " }, missingFile).transcribeRegion, "us-east-1");
  assert.throws(() => readConfig({ ...env, TRANSCRIBE_REGION: "Brasil" }, missingFile), /TRANSCRIBE_REGION/);
  for (const value of ["0", "345001", "360000", "2m", ""]) {
    assert.throws(() => readConfig({ ...env, TRANSCRIBE_TIMEOUT_MS: value }, missingFile), /TRANSCRIBE_TIMEOUT_MS/, value);
  }
});

test("S3_ENDPOINT_PUBLICO é opcional e recusa credenciais e esquema alheio", () => {
  assert.equal(readConfig({ ...env, S3_ENDPOINT_PUBLICO: "http://localhost:9000" }, missingFile).s3EndpointPublico,
    "http://localhost:9000/");
  for (const value of ["localhost:9000", "ftp://localhost", "http://u:p@localhost:9000"]) {
    assert.throws(() => readConfig({ ...env, S3_ENDPOINT_PUBLICO: value }, missingFile), /S3_ENDPOINT_PUBLICO/, value);
  }
});

test("central administrativa: fechada e sem orçamento por padrão", () => {
  const { admin } = readConfig(env, missingFile);
  assert.deepEqual(admin, {
    credenciais: undefined, uids: [], servicosDeCusto: [], regioesDeCusto: [], tagDeCusto: undefined, orcamentoMensalUsd: undefined, custoCacheMinutos: 360, instanciaEc2: undefined,
  });
});

test("central administrativa: lê UIDs, serviços, orçamento, cache e instância", () => {
  const { admin } = readConfig({
    ...env, ADMIN_PLATAFORMA_UIDS: " uidA , uidB,uidA ", CUSTO_SERVICOS: "Amazon Bedrock, EC2 - Other",
    CUSTO_ORCAMENTO_MENSAL_USD: "150.50", CUSTO_CACHE_MINUTOS: "120", MONITOR_EC2_INSTANCIA: "i-0123456789abcdef0",
  }, missingFile);
  assert.deepEqual(admin, {
    credenciais: undefined, uids: ["uidA", "uidB"], servicosDeCusto: ["Amazon Bedrock", "EC2 - Other"], regioesDeCusto: [], tagDeCusto: undefined, orcamentoMensalUsd: "150.50",
    custoCacheMinutos: 120, instanciaEc2: "i-0123456789abcdef0",
  });
});

test("central administrativa: recusa formatos inválidos", () => {
  assert.throws(() => readConfig({ ...env, ADMIN_PLATAFORMA_UIDS: "uid com espaço" }, missingFile), /ADMIN_PLATAFORMA_UIDS/);
  assert.throws(() => readConfig({ ...env, CUSTO_ORCAMENTO_MENSAL_USD: "-5" }, missingFile), /CUSTO_ORCAMENTO_MENSAL_USD/);
  assert.throws(() => readConfig({ ...env, CUSTO_ORCAMENTO_MENSAL_USD: "1,5" }, missingFile), /CUSTO_ORCAMENTO_MENSAL_USD/);
  assert.throws(() => readConfig({ ...env, MONITOR_EC2_INSTANCIA: "traco-hml-app" }, missingFile), /MONITOR_EC2_INSTANCIA/);
  assert.throws(() => readConfig({ ...env, CUSTO_CACHE_MINUTOS: "0" }, missingFile), /CUSTO_CACHE_MINUTOS/);
});

test("central administrativa: chave própria da AWS vai em par e nunca aparece em texto", () => {
  const { admin } = readConfig({ ...env, ADMIN_AWS_ACCESS_KEY_ID: "AKIAFICTICIA", ADMIN_AWS_SECRET_ACCESS_KEY: "segredo-ficticio" }, missingFile);
  assert.equal(admin.credenciais?.accessKeyId.revelar(), "AKIAFICTICIA");
  assert.equal(admin.credenciais?.secretAccessKey.revelar(), "segredo-ficticio");
  assert.doesNotMatch(JSON.stringify(admin) + inspect(admin), /segredo-ficticio|AKIAFICTICIA/);
  assert.equal(admin.credenciais?.origem, "admin");
  assert.throws(() => readConfig({ ...env, ADMIN_AWS_ACCESS_KEY_ID: "AKIAFICTICIA" }, missingFile), /vão juntas/);
});

test("central administrativa: sem chave própria, usa a chave IAM do Bedrock; a própria tem prioridade", () => {
  const bedrock = { BEDROCK_AWS_ACCESS_KEY_ID: "AKIABEDROCK", BEDROCK_AWS_SECRET_ACCESS_KEY: "segredo-bedrock" };
  const reaproveitada = readConfig({ ...env, ...bedrock }, missingFile).admin.credenciais;
  assert.equal(reaproveitada?.origem, "bedrock");
  assert.equal(reaproveitada?.accessKeyId.revelar(), "AKIABEDROCK");
  const propria = readConfig({ ...env, ...bedrock, ADMIN_AWS_ACCESS_KEY_ID: "AKIAADMIN", ADMIN_AWS_SECRET_ACCESS_KEY: "s" }, missingFile);
  assert.equal(propria.admin.credenciais?.accessKeyId.revelar(), "AKIAADMIN");
  assert.equal(readConfig({ ...env, BEDROCK_AWS_ACCESS_KEY_ID: "AKIABEDROCK" }, missingFile).admin.credenciais, undefined);
});

test("central administrativa: região e tag de custo", () => {
  const { admin } = readConfig({ ...env, CUSTO_REGIOES: "us-east-1, global", CUSTO_TAG: "projeto=traco" }, missingFile);
  assert.deepEqual(admin.regioesDeCusto, ["us-east-1", "global"]);
  assert.deepEqual(admin.tagDeCusto, { chave: "projeto", valor: "traco" });
  assert.throws(() => readConfig({ ...env, CUSTO_REGIOES: "Virginia" }, missingFile), /CUSTO_REGIOES/);
  assert.throws(() => readConfig({ ...env, CUSTO_TAG: "projeto" }, missingFile), /CUSTO_TAG/);
});
