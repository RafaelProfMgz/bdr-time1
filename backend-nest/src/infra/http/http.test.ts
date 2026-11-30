import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { IsString } from "class-validator";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation, pythonJsonError } from "./http";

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

  const invalid = await post("{}");
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), {
    detail: [{ type: "missing", loc: ["body", "nome"], msg: "Field required", input: {} }],
  });
});
