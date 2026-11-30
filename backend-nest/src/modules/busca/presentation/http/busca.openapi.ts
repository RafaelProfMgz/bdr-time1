import { applyDecorators, type Type } from "@nestjs/common";
import { ApiOperation, ApiProperty, ApiQuery, ApiResponse } from "@nestjs/swagger";
import { ApiPermissao } from "../../../../infra/http/http";
import { ApiEmpresaAtiva } from "../../../empresa/presentation/http/acesso.http";
import { TIPOS_HISTORICO } from "../../domain/busca";

export class Erro {
  @ApiProperty({ example: "exige a permissão orcamento:criar" }) detail!: string;
}

export class ValidationError {
  @ApiProperty({ type: "array", items: { oneOf: [{ type: "string" }, { type: "integer" }] } }) loc!: (string | number)[];
  @ApiProperty() msg!: string;
  @ApiProperty() type!: string;
  @ApiProperty({ required: false, description: "Valor recebido" }) input?: unknown;
  @ApiProperty({ required: false, type: Object }) ctx?: Record<string, unknown>;
}

export class HTTPValidationError {
  @ApiProperty({ type: [ValidationError], required: false }) detail?: ValidationError[];
}

const DESCRICAO_ERRO: Record<number, string> = {
  400: "`X-Empresa-Id` ausente quando o usuário tem várias empresas",
  401: "Token ausente, inválido, expirado ou revogado",
  403: "Sem vínculo com a empresa ou sem a permissão exigida",
  503: "Autenticação não configurada no servidor",
};

type Esquema = Record<string, unknown>;
interface Parametro {
  name: string;
  required?: boolean;
  description?: string;
  schema: Esquema;
}

const anulavel = (esquema: Esquema): Esquema => ({ anyOf: [esquema, { type: "null" }] });

export const consulta = (descricao: string): Parametro => ({
  name: "q", required: true, description: descricao,
  schema: { description: descricao, maxLength: 200, minLength: 1, title: "Q", type: "string" },
});

export const obraId: Parametro = {
  name: "obra_id",
  schema: { ...anulavel({ exclusiveMinimum: 0, maximum: 2147483647, type: "integer" }), title: "Obra Id" },
};

export const limite = (padrao: number, maximo: number): Parametro => ({
  name: "limite", schema: { default: padrao, maximum: maximo, minimum: 1, title: "Limite", type: "integer" },
});

export const offset: Parametro = {
  name: "offset", schema: { default: 0, exclusiveMaximum: 1000, minimum: 0, title: "Offset", type: "integer" },
};

export const tipoHistorico: Parametro = {
  name: "tipo", schema: { ...anulavel({ enum: [...TIPOS_HISTORICO], type: "string" }), title: "Tipo" },
};

export const incluirPendentes: Parametro = {
  name: "incluir_pendentes",
  description: "Inclui o que ainda não foi revisado (exige projeto:importar)",
  schema: {
    default: false, description: "Inclui o que ainda não foi revisado (exige projeto:importar)",
    title: "Incluir Pendentes", type: "boolean",
  },
};

export const filtrosDeItens: Parametro[] = [
  obraId,
  { name: "insumo_id", schema: { ...anulavel({ format: "uuid", type: "string" }), title: "Insumo Id" } },
  {
    name: "quantidade", description: "Quantidade aproximada: a faixa abre até 5 itens",
    schema: {
      ...anulavel({ exclusiveMinimum: 0, maximum: 1000000000000, type: "number" }),
      description: "Quantidade aproximada: a faixa abre até 5 itens", title: "Quantidade",
    },
  },
  {
    name: "fornecedor", description: "Nome aproximado do fornecedor",
    schema: {
      ...anulavel({ maxLength: 200, minLength: 2, type: "string" }),
      description: "Nome aproximado do fornecedor", title: "Fornecedor",
    },
  },
];

interface Busca {
  operationId: string;
  summary: string;
  permissao: string;
  detalhe?: string;
  parametros: Parametro[];
  resposta: Type<unknown>;
  lista?: boolean;
}

export function ApiBusca({ operationId, summary, permissao, detalhe, parametros, resposta, lista }: Busca) {
  return applyDecorators(
    ApiOperation({
      operationId, summary,
      description: `**Permissão:** \`${permissao}\`${detalhe ? `\n\n${detalhe}` : ""}`,
    }),
    ApiPermissao(permissao),
    ...parametros.map(({ name, required = false, description, schema }) => ApiQuery({ name, required, description, schema })),
    ApiEmpresaAtiva(),
    ApiResponse({ status: 200, description: "Successful Response", type: resposta, isArray: lista }),
    ...[400, 401, 403, 503].map((status) => ApiResponse({ status, description: DESCRICAO_ERRO[status], type: Erro })),
    ApiResponse({ status: 422, description: "Validation Error", type: HTTPValidationError }),
  );
}
