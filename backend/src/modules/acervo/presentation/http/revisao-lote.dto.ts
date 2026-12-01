import { ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { comprimentoMaximo, comprimentoMinimo, textoValido } from "./mensagens.http";

const aparar = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;

@ApiSchema({
  name: "AprovacaoEmLote",
  description: "Aprovação de todas as linhas pendentes de uma aba. Linhas com alerta só entram com `incluir_alertas` e justificativa.",
})
export class AprovacaoEmLoteDto {
  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional() @IsBoolean() incluir_alertas?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true, minLength: 5, maxLength: 500 })
  @IsOptional() @Transform(aparar) @IsString(textoValido) @MinLength(5, comprimentoMinimo(5)) @MaxLength(500, comprimentoMaximo(500))
  justificativa?: string | null;
}

