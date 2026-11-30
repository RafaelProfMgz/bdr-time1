import { applyDecorators, type Type } from "@nestjs/common";
import { ApiOperation, ApiParam, ApiProperty, ApiQuery, ApiResponse } from "@nestjs/swagger";
import { ApiPermissao } from "../../../../infra/http/http";
import { ApiHeaderEmpresa, ApiResposta422 } from "../../../../infra/http/openapi";
import { inteiroJsonLiteral } from "../../../acervo/infra/inteiro-json";
import { ENTIDADES } from "../../domain/arquivo";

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

export const DOCUMENTO_ID = {
  name: "documento_id",
  schema: { type: "integer", minimum: 1, maximum: inteiroJsonLiteral("9223372036854775807") },
};

export const CONSULTA = [
  { name: "entidade", schema: { type: "string", enum: [...ENTIDADES] } },
  { name: "entidade_id", schema: { type: "string", minLength: 1, maxLength: 40 } },
];

interface Operacao {
  operationId: string;
  summary: string;
  permissao: string;
  detalhe: string;
  naoEncontrado?: boolean;
  caminho?: typeof DOCUMENTO_ID[];
  consulta?: typeof CONSULTA;
  status?: number;
  resposta: Type | [Type];
}

export function ApiArquivos({
  operationId, summary, permissao, detalhe, naoEncontrado, caminho = [], consulta = [], status = 200, resposta,
}: Operacao) {
  const erros = [400, 401, 403, ...(naoEncontrado ? [404] : []), 503];
  return applyDecorators(
    ApiOperation({ operationId, summary, description: `**Permissão:** \`${permissao}\`\n\n${detalhe}` }),
    ApiPermissao(permissao),
    ...caminho.map(({ name, schema }) => ApiParam({ name, required: true, schema })),
    ...consulta.map(({ name, schema }) => ApiQuery({ name, required: true, schema })),
    ApiHeaderEmpresa(),
    ApiResponse({ status, description: "Successful Response", type: resposta }),
    ...erros.map((codigo) => ApiResponse({ status: codigo, description: DESCRICAO_ERRO[codigo], type: Erro })),
    ApiResposta422(),
  );
}
