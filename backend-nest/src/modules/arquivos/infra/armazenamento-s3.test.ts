import assert from "node:assert/strict";
import { test } from "node:test";
import { ArmazenamentoS3, enderecoPublico } from "./armazenamento-s3";

const AWS = { region: "us-east-1", bucket: "traco-documentos", s3Endpoint: "http://minio:9000/", queueUrl: undefined, sqsEndpoint: undefined };
const CHAVE = "empresas/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/arquivos/abc.pdf";

function armazenamento(env: NodeJS.ProcessEnv = {}) {
  process.env.AWS_ACCESS_KEY_ID = "chave";
  process.env.AWS_SECRET_ACCESS_KEY = "segredo";
  return new ArmazenamentoS3(AWS, 100, env);
}

test("a URL de leitura é de caminho, no endpoint público, e vale o tempo pedido", async () => {
  const s3 = armazenamento({ S3_ENDPOINT_PUBLICO: "http://localhost:9000" });
  const url = new URL(await s3.urlDeLeitura(CHAVE, 300));
  assert.equal(url.origin, "http://localhost:9000");
  assert.equal(url.pathname, `/traco-documentos/${CHAVE}`);
  assert.equal(url.searchParams.get("X-Amz-Expires"), "300");
  assert.equal(url.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
  s3.onApplicationShutdown();
});

test("sem endpoint público a URL usa o endpoint do S3", async () => {
  const s3 = armazenamento();
  assert.equal(new URL(await s3.urlDeLeitura(CHAVE, 300)).origin, "http://minio:9000");
  s3.onApplicationShutdown();
});

test("a URL de envio vale 15 min, assina o Content-Type e não fixa o checksum de um corpo vazio", async () => {
  const s3 = armazenamento({ S3_ENDPOINT_PUBLICO: "http://localhost:9000" });
  const com = new URL(await s3.urlDeEnvio(CHAVE, "application/pdf"));
  assert.equal(com.searchParams.get("X-Amz-Expires"), "900");
  assert.match(com.searchParams.get("X-Amz-SignedHeaders") ?? "", /content-type/);
  assert.deepEqual([...com.searchParams.keys()].filter((nome) => /checksum/i.test(nome)), []);
  const sem = new URL(await s3.urlDeEnvio(CHAVE, null));
  assert.doesNotMatch(sem.searchParams.get("X-Amz-SignedHeaders") ?? "", /content-type/);
  s3.onApplicationShutdown();
});

test("o endereço público precisa ser uma URL HTTP(S) sem credenciais", () => {
  assert.equal(enderecoPublico({}), undefined);
  assert.equal(enderecoPublico({ S3_ENDPOINT_PUBLICO: "  " }), undefined);
  assert.equal(enderecoPublico({ S3_ENDPOINT_PUBLICO: "https://s3.example.test" }), "https://s3.example.test/");
  for (const invalido of ["localhost:9000", "ftp://x.test", "http://u:p@x.test", "texto"]) {
    assert.throws(() => enderecoPublico({ S3_ENDPOINT_PUBLICO: invalido }), /S3_ENDPOINT_PUBLICO/, invalido);
  }
});

function comResposta(erro: unknown) {
  const s3 = armazenamento();
  const interno = s3 as unknown as { s3: { send: () => Promise<unknown> } };
  interno.s3.send = async () => {
    if (erro instanceof Error) throw erro;
    return erro;
  };
  return s3;
}

test("tamanho devolve o ContentLength e null só quando o objeto não existe", async () => {
  assert.equal(await comResposta({ ContentLength: 42 }).tamanho(CHAVE), 42);
  assert.equal(await comResposta(Object.assign(new Error("x"), { name: "NotFound", $metadata: { httpStatusCode: 404 } })).tamanho(CHAVE), null);
  assert.equal(await comResposta(Object.assign(new Error("x"), { name: "UnknownError", $metadata: { httpStatusCode: 404 } })).tamanho(CHAVE), null);
});

test("tamanho lança qualquer outra falha em vez de dizer que o objeto não existe", async () => {
  for (const erro of [
    Object.assign(new Error("negado"), { name: "Forbidden", $metadata: { httpStatusCode: 403 } }),
    Object.assign(new Error("fora do ar"), { name: "InternalError", $metadata: { httpStatusCode: 500 } }),
    new Error("ECONNREFUSED"),
  ]) await assert.rejects(comResposta(erro).tamanho(CHAVE), erro);
  await assert.rejects(comResposta({}).tamanho(CHAVE), /não informou o tamanho/);
});
