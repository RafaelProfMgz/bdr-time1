import { UnprocessableEntityException } from "@nestjs/common";
import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { legacyValidation } from "../../../../infra/http/http";
import { IsPydanticDecimal } from "../../../../infra/http/pydantic";
import type { ValidarChaves } from "../../domain/assistente";
import type { Chaves } from "../../domain/planejamento";

const UF = /^[A-Z]{2}$/;
const medida = (maximo: number, description?: string) => ApiPropertyOptional({
  anyOf: [{ type: "number", minimum: 0, maximum: maximo }, { type: "string" }, { type: "null" }],
  ...(description ? { description } : {}),
});

@ApiSchema({ name: "ChavesDoPedido-Input", description: "Chaves extraídas do pedido. Nulo = não informado (nunca é preenchido com estimativa)." })
export class ChavesDoPedidoDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 80 })
  @IsString() @MinLength(1) @MaxLength(80) tipologia!: string;

  @medida(1e9, "Área construída em m²") @IsOptional() @IsPydanticDecimal({ ge: 0, le: 1e9 }) area?: string | null;
  @medida(1e9) @IsOptional() @IsPydanticDecimal({ ge: 0, le: 1e9 }) capacidade?: string | null;
  @medida(1e6, "Em metros") @IsOptional() @IsPydanticDecimal({ ge: 0, le: 1e6 }) comprimento?: string | null;
  @medida(1e6, "Em metros") @IsOptional() @IsPydanticDecimal({ ge: 0, le: 1e6 }) largura?: string | null;
  @medida(1e6, "Em metros") @IsOptional() @IsPydanticDecimal({ ge: 0, le: 1e6 }) altura?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, minLength: 1, maxLength: 80 })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) fundacao?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, pattern: UF.source })
  @IsOptional() @IsString() @Matches(UF) uf?: string | null;
}

@ApiSchema({ name: "PerguntaAoAssistente" })
export class PerguntaAoAssistenteDto {
  @ApiProperty({ type: String, minLength: 3, maxLength: 2000, description: "Pedido em texto livre" })
  @IsString() @MinLength(3) @MaxLength(2000) pergunta!: string;
}

type Detalhe = { loc?: unknown[] }[];

/** Valida o corpo com as regras e mensagens do Pydantic. Inválido lança 422 no formato do FastAPI. */
export async function validarCorpo<T extends object>(classe: new () => T, corpo: unknown): Promise<T> {
  return await legacyValidation().transform(corpo, { type: "body", metatype: classe, data: undefined }) as T;
}

export function chavesDoDto(dto: ChavesDoPedidoDto): Chaves {
  return {
    tipologia: dto.tipologia,
    area: dto.area ?? null,
    capacidade: dto.capacidade ?? null,
    comprimento: dto.comprimento ?? null,
    largura: dto.largura ?? null,
    altura: dto.altura ?? null,
    fundacao: dto.fundacao ?? null,
    uf: dto.uf ?? null,
  };
}

/** As mesmas regras do corpo de `/planejamento/semelhantes`, aplicadas às chaves que a IA montou. */
export const validarChaves: ValidarChaves = async (dados) => {
  try {
    return { ok: true, chaves: chavesDoDto(await validarCorpo(ChavesDoPedidoDto, dados)) };
  } catch (erro) {
    if (!(erro instanceof UnprocessableEntityException)) throw erro;
    const detalhe = (erro.getResponse() as { detail?: Detalhe }).detail ?? [];
    return { ok: false, campos: detalhe.map(({ loc }) => loc?.[1] as string | number | undefined) };
  }
};
