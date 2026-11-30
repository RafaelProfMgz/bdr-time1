import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { IsString } from "class-validator";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation, pythonJsonError, pythonJsonParse } from "./http";

class Input {
  @IsString()
  nome!: string;
}

@Controller("eco")
class EcoController {
  @Post()
  create(@Body() input: Input) {
    return input;
  }
}

@Module({ controllers: [EcoController] })
class EcoModule {}

const legacy: [string, number, string][] = [
  ['{"nome": ', 9, "Expecting value"],
  ["{bad", 1, "Expecting property name enclosed in double quotes"],
  ['{"a":1,}', 7, "Expecting property name enclosed in double quotes"],
  ['{\n "nome": "a",\n "b": }', 22, "Expecting value"],
  ["[1,2", 4, "Expecting ',' delimiter"],
  ['{"nome": "a"} x', 14, "Extra data"],
  ['{"nome": "a', 9, "Unterminated string starting at"],
  ['{"nome": "a\\', 9, "Unterminated string starting at"],
  ['{"nome": "a\nb"}', 11, "Invalid control character at"],
  ['{"nome": "a\\qb"}', 11, "Invalid \\escape"],
  ['{"nome": "a\\u12G4"}', 12, "Invalid \\uXXXX escape"],
  ['{"a": "\\ud83d\\u12zz"}', 14, "Invalid \\uXXXX escape"],
  ['{"nome" 1}', 8, "Expecting ':' delimiter"],
  ['{"nome": tru}', 9, "Expecting value"],
  ['{"nome": 01}', 10, "Expecting ',' delimiter"],
  ['{"nome": 1.}', 10, "Expecting ',' delimiter"],
  ['{"nome": -}', 9, "Expecting value"],
  ["[1,]", 3, "Expecting value"],
  ["[1 2]", 3, "Expecting ',' delimiter"],
  ["[", 1, "Expecting value"],
  ["{", 1, "Expecting property name enclosed in double quotes"],
  ['{"a"', 4, "Expecting ':' delimiter"],
  ["{'a': 1}", 1, "Expecting property name enclosed in double quotes"],
  ['{"a": 1}}', 8, "Extra data"],
  ['{"nome": "😀", x}', 14, "Expecting property name enclosed in double quotes"],
  ['{"a":NaN}x', 9, "Extra data"],
  ['{"a": 1,\n "b" 2}', 14, "Expecting ':' delimiter"],
  ["x", 0, "Expecting value"],
];

test("pythonJsonError reproduz posição e mensagem do decoder do legado", () => {
  for (const [text, position, error] of legacy) {
    assert.deepEqual(pythonJsonError(text), { error, position }, text);
  }
});

test("pythonJsonError aceita o que o decoder do legado aceita", () => {
  for (const text of ['{"a": [1, 2.5e3, null, true, "\\u00e9"]}', "[]", '"x"', "1", "NaN", "-Infinity"]) {
    assert.equal(pythonJsonError(text), undefined, text);
  }
});

test("pythonJsonParse devolve o mesmo valor que JSON.parse e aceita as constantes do decoder Python", () => {
  const validos = [
    '{"a": [1, -2.5e3, 0.1, null, true, false, "\\u00e9\\ud83d\\ude00 \\n\\t\\"\\\\\\/"], "b": {"c": {}}, "": 1}',
    '{"__proto__": {"x": 1}, "a": 1, "a": 2, "2": 1, "1": 2}',
    '  [ ]  ', '{}', '"x"', "1", "-0", "1E400", "12345678901234567890", "null", "true",
    '"\\ud800"', '{"a":"😀é"}',
  ];
  for (const text of validos) {
    const analise = pythonJsonParse(text);
    assert.equal(analise.ok, true, text);
    assert.deepEqual(analise.ok && analise.value, JSON.parse(text), text);
    assert.deepEqual(analise.ok && Object.keys(Object(analise.value)), Object.keys(Object(JSON.parse(text))), text);
  }
  const proto = pythonJsonParse('{"__proto__": {"x": 1}}');
  assert.equal(proto.ok && Object.getPrototypeOf(proto.value), Object.prototype);
  assert.equal(Object.hasOwn((proto.ok && proto.value) as object, "__proto__"), true);

  const especiais = pythonJsonParse('{"a": [NaN, Infinity, -Infinity], "b": NaN}');
  assert.equal(especiais.ok, true);
  const valor = (especiais.ok ? especiais.value : {}) as { a: number[]; b: number };
  assert.ok(Number.isNaN(valor.a[0]) && Number.isNaN(valor.b));
  assert.deepEqual(valor.a.slice(1), [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]);
});

test("corpo JSON malformado devolve 422 json_invalid no formato do legado", async (t) => {
  const app = await NestFactory.create<NestExpressApplication>(EcoModule, {
    logger: false,
    abortOnError: false,
    bodyParser: false,
  });
  t.after(() => app.close());
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const url = `${await app.getUrl()}/eco`;
  const post = (body: string) => fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });

  const malformed = await post('{"nome": ');
  assert.equal(malformed.status, 422);
  assert.deepEqual(await malformed.json(), {
    detail: [{
      type: "json_invalid",
      loc: ["body", 9],
      msg: "JSON decode error",
      input: {},
      ctx: { error: "Expecting value" },
    }],
  });

  const valid = await post('{"nome": "a"}');
  assert.equal(valid.status, 201);
  assert.deepEqual(await valid.json(), { nome: "a" });

  for (const literal of ["NaN", "Infinity", "-Infinity"]) {
    const aceito = await post(`{"nome": "a", "extra": ${literal}}`);
    assert.equal(aceito.status, 201, literal);
    assert.deepEqual(await aceito.json(), { nome: "a", extra: null });
  }

  const naoFinito = await post('{"nome": NaN}');
  assert.equal(naoFinito.status, 422);
  assert.match(naoFinito.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual(await naoFinito.json(), {
    detail: [{ type: "string_type", loc: ["body", "nome"], msg: "Input should be a valid string", input: "NaN" }],
  });

  const invalid = await post("{}");
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), {
    detail: [{ type: "missing", loc: ["body", "nome"], msg: "Field required", input: {} }],
  });
});

async function iniciarEco(t: test.TestContext, limite?: number) {
  const app = await NestFactory.create<NestExpressApplication>(EcoModule, {
    logger: false,
    abortOnError: false,
    bodyParser: false,
  });
  t.after(() => app.close());
  legacyJsonBody(app, limite);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  return `${await app.getUrl()}/eco`;
}

const corpoDe = (bytes: number) => {
  const prefixo = '{"nome": "';
  const sufixo = '"}';
  return prefixo + "a".repeat(bytes - prefixo.length - sufixo.length) + sufixo;
};

test("corpo JSON acima de 100 KB passa com o limite padrão", async (t) => {
  const url = await iniciarEco(t);
  for (const kb of [169, 849]) {
    const resposta = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: corpoDe(kb * 1024),
    });
    assert.equal(resposta.status, 201, `${kb} KB`);
    assert.equal(((await resposta.json()) as { nome: string }).nome.length, kb * 1024 - 12);
  }
});

test("corpo acima do limite devolve 413 com detail em JSON, nunca 500", async (t) => {
  const limite = 5 * 1024 * 1024;
  const url = await iniciarEco(t);
  const noLimite = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: corpoDe(limite),
  });
  assert.equal(noLimite.status, 201);
  await noLimite.arrayBuffer();

  const json = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: corpoDe(limite + 1),
  });
  assert.equal(json.status, 413);
  assert.match(json.headers.get("content-type") ?? "", /^application\/json/);
  const corpo = (await json.json()) as { detail: unknown };
  assert.equal(typeof corpo.detail, "string");
  assert.deepEqual(Object.keys(corpo), ["detail"]);

  const formulario = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `nome=${"a".repeat(limite)}`,
  });
  assert.equal(formulario.status, 413);
  assert.equal(typeof ((await formulario.json()) as { detail: unknown }).detail, "string");
});

test("o limite do corpo é configurável", async (t) => {
  const url = await iniciarEco(t, 2048);
  const aceito = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: corpoDe(2048),
  });
  assert.equal(aceito.status, 201);
  await aceito.arrayBuffer();
  const recusado = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: corpoDe(2049),
  });
  assert.equal(recusado.status, 413);
  assert.match(((await recusado.json()) as { detail: string }).detail, /2048/);
});
