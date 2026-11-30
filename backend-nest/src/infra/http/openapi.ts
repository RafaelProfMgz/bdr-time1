import { applyDecorators } from "@nestjs/common";
import { ApiHeader, ApiResponse } from "@nestjs/swagger";
import type { OpenAPIObject } from "@nestjs/swagger";

const DESCRICAO_EMPRESA = "Empresa ativa. Opcional se o usuário pertence a uma só empresa.";

const VALIDATION_ERROR = {
  properties: {
    loc: {
      items: { anyOf: [{ type: "string" }, { type: "integer" }] },
      title: "Location",
      type: "array",
    },
    msg: { title: "Message", type: "string" },
    type: { title: "Error Type", type: "string" },
    input: { title: "Input" },
    ctx: { title: "Context", type: "object" },
  },
  required: ["loc", "msg", "type"],
  title: "ValidationError",
  type: "object",
};

const HTTP_VALIDATION_ERROR = {
  properties: {
    detail: {
      items: { $ref: "#/components/schemas/ValidationError" },
      title: "Detail",
      type: "array",
    },
  },
  title: "HTTPValidationError",
  type: "object",
};

export const ApiHeaderEmpresa = () => ApiHeader({
  name: "x-empresa-id",
  required: false,
  description: DESCRICAO_EMPRESA,
  schema: {
    anyOf: [{ type: "string", format: "uuid" }, { type: "null" }],
    title: "X-Empresa-Id",
    description: DESCRICAO_EMPRESA,
  },
});

export const ApiResposta422 = () => applyDecorators(ApiResponse({
  status: 422,
  description: "Validation Error",
  content: { "application/json": { schema: { $ref: "#/components/schemas/HTTPValidationError" } } },
}));

export function registrarSchemasPadrao(documento: OpenAPIObject): OpenAPIObject {
  const components = documento.components ?? {};
  return {
    ...documento,
    components: {
      ...components,
      schemas: {
        ...components.schemas,
        HTTPValidationError: HTTP_VALIDATION_ERROR,
        ValidationError: VALIDATION_ERROR,
      },
    },
  };
}
