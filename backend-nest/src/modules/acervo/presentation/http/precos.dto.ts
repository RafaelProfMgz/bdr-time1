import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  IsIn, IsObject, IsOptional, IsString, MaxLength, MinLength, Validate, ValidateNested,
  ValidatorConstraint, type ValidationArguments, type ValidatorConstraintInterface,
} from "class-validator";
import { decimalAcimaDoLimite, decimalNegativo, lerDecimal } from "../../domain/decimal";
import type { AcaoRevisao } from "../../domain/preco";
import { comprimentoMaximo, comprimentoMinimo, opcoes, textoValido } from "./mensagens.http";

const ACOES = ["aprovar", "corrigir", "rejeitar"] as const;

const aparar = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;
const decimal = ({ value }: { value: unknown }) => lerDecimal(value) ?? value;

@ValidatorConstraint({ name: "precoUnitario" })
class PrecoUnitario implements ValidatorConstraintInterface {
  validate(valor: unknown) {
    return typeof valor === "string" && lerDecimal(valor) === valor && !decimalNegativo(valor) && !decimalAcimaDoLimite(valor);
  }

  defaultMessage({ value }: ValidationArguments) {
    if (typeof value !== "string" || lerDecimal(value) !== value) return "Input should be a valid decimal";
    return decimalNegativo(value) ? "Input should be greater than or equal to 0" : "Input should be less than 10000000000000";
  }
}

@ApiSchema({ name: "CorrecaoPreco" })
export class CorrecaoPrecoDto {
  @ApiPropertyOptional({ type: String, nullable: true, minLength: 1, maxLength: 2000 })
  @IsOptional() @Transform(aparar) @IsString(textoValido) @MinLength(1, comprimentoMinimo(1)) @MaxLength(2000, comprimentoMaximo(2000))
  descricao?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, minLength: 0, maxLength: 20 })
  @IsOptional() @Transform(aparar) @IsString(textoValido) @MaxLength(20, comprimentoMaximo(20)) unidade?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    anyOf: [{ type: "number", minimum: 0, exclusiveMaximum: 1e13 as never }, { type: "string" }],
  })
  @IsOptional() @Transform(decimal) @Validate(PrecoUnitario) preco_unitario?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, minLength: 0, maxLength: 20 })
  @IsOptional() @Transform(aparar) @IsString(textoValido) @MaxLength(20, comprimentoMaximo(20)) centro_custo_codigo?: string | null;
}

@ApiSchema({ name: "RevisaoPreco", description: "Revisão humana de um preço da planilha. Corrigir e rejeitar exigem justificativa." })
export class RevisaoPrecoDto {
  @ApiProperty({ enum: ACOES })
  @IsIn([...ACOES], opcoes(ACOES)) acao!: AcaoRevisao;

  @ApiPropertyOptional({ type: String, nullable: true, minLength: 5, maxLength: 500 })
  @IsOptional() @Transform(aparar) @IsString(textoValido) @MinLength(5, comprimentoMinimo(5)) @MaxLength(500, comprimentoMaximo(500))
  justificativa?: string | null;

  @ApiPropertyOptional({ type: CorrecaoPrecoDto, nullable: true })
  @IsOptional() @IsObject() @ValidateNested() @Type(() => CorrecaoPrecoDto) correcao?: CorrecaoPrecoDto | null;
}
