import { applyDecorators, type Type } from "@nestjs/common";
import { ApiOperation, ApiParam, ApiProperty, ApiQuery, ApiResponse } from "@nestjs/swagger";
import { ApiPermissao } from "../../../../infra/http/http";
import { ApiHeaderEmpresa, ApiResposta422 } from "../../../../infra/http/openapi";
import { inteiroJsonLiteral } from "../../infra/inteiro-json";

export class Erro {
  @ApiProperty({ example: "exige a permissão orcamento:criar" }) detail!: string;
}

const DESCRICAO_ERRO: Record<number, string> = {
  400: "`X-Empresa-Id` ausente quando o usuário tem várias empresas",
  401: "Token ausente, inválido, expirado ou revogado",
  403: "Sem vínculo com a empresa ou sem a permissão exigida",
  404: "Não encontrado (ou pertence a outra empresa)",
  503: "Autenticação não configurada no servidor",
};

type Esquema = Record<string, unknown>;
interface Parametro {
  name: string;
  description?: string;
  schema: Esquema;
}

export const ID_OBRA: Esquema = { type: "integer", minimum: 1, maximum: 2147483647 };

export const ID_BIGINT: Esquema = { type: "integer", minimum: 1, maximum: inteiroJsonLiteral("9223372036854775807") };

export function paginaDaObra(padrao = 100): Parametro[] {
  return [
    { name: "limite", schema: { type: "integer", default: padrao, minimum: 1, maximum: 500 } },
    { name: "deslocamento", schema: { type: "integer", default: 0, minimum: 0, maximum: 1000000 } },
  ];
}

export const BUSCA: Parametro = { name: "busca", schema: { type: "string", maxLength: 120, nullable: true } };

interface Leitura {
  operationId: string;
  summary: string;
  permissao: string;
  detalhe?: string;
  naoEncontrado?: boolean;
  caminho?: Parametro[];
  consulta?: Parametro[];
  status?: number;
  resposta?: Type | [Type];
}

export function ApiLeitura({
  operationId, summary, permissao, detalhe, naoEncontrado, caminho = [], consulta = [], status = 200, resposta,
}: Leitura) {
  const erros = [400, 401, 403, ...(naoEncontrado ? [404] : []), 503];
  return applyDecorators(
    ApiOperation({
      operationId, summary,
      description: `**Permissão:** \`${permissao}\`${detalhe ? `\n\n${detalhe}` : ""}`,
    }),
    ApiPermissao(permissao),
    ...caminho.map(({ name, schema }) => ApiParam({ name, required: true, schema })),
    ...consulta.map(({ name, description, schema }) => ApiQuery({
      name, required: false, description, schema: description ? { ...schema, description } : schema,
    })),
    ApiHeaderEmpresa(),
    ApiResponse({ status, description: "Successful Response", ...(resposta && { type: resposta }) }),
    ...erros.map((codigo) => ApiResponse({ status: codigo, description: DESCRICAO_ERRO[codigo], type: Erro })),
    ApiResposta422(),
  );
}
