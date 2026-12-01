import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { OpenAPIObject } from "@nestjs/swagger";
import { registrarSchemasPadrao } from "./openapi";

test("HTTPValidationError e ValidationError saem iguais aos do contrato", () => {
  const contrato = JSON.parse(readFileSync("../docs/api/openapi.json", "utf8")) as OpenAPIObject;
  const documento = registrarSchemasPadrao({ openapi: "3.0.0", info: { title: "t", version: "1" }, paths: {} });
  for (const nome of ["HTTPValidationError", "ValidationError"]) {
    assert.deepEqual(documento.components?.schemas?.[nome], contrato.components?.schemas?.[nome], nome);
  }
});

test("registrarSchemasPadrao preserva os schemas já existentes", () => {
  const documento = registrarSchemasPadrao({
    openapi: "3.0.0", info: { title: "t", version: "1" }, paths: {},
    components: { schemas: { Outro: { type: "string" } } },
  });
  assert.deepEqual(documento.components?.schemas?.Outro, { type: "string" });
});

test("registrarSchemasPadrao move o schema multipart da extensão para o requestBody", () => {
  const multipart = { type: "object", properties: { anexos: { type: "array" } } };
  const documento = registrarSchemasPadrao({
    openapi: "3.0.0", info: { title: "t", version: "1" },
    paths: {
      "/a": {
        post: { "x-corpo-multipart": multipart, requestBody: { required: true, content: { "application/json": { schema: { type: "string" } } } } },
        get: { responses: {} },
      },
    } as unknown as OpenAPIObject["paths"],
  });
  assert.deepEqual(documento.paths["/a"].post, {
    requestBody: {
      required: true,
      content: { "application/json": { schema: { type: "string" } }, "multipart/form-data": { schema: multipart } },
    },
  });
  assert.deepEqual(documento.paths["/a"].get, { responses: {} });
});
