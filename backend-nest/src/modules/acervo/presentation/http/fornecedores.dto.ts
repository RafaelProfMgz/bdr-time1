import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { UFS, type NovoFornecedor } from "../../domain/fornecedor";
import { comprimentoMaximo, comprimentoMinimo, opcoes, padrao, textoValido } from "./mensagens.http";

const aparar = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const opcional = (maxLength: number) => ApiPropertyOptional({ type: String, nullable: true, minLength: 0, maxLength });

@ApiSchema({ name: "NovoFornecedor" })
export class NovoFornecedorDto implements NovoFornecedor {
  @ApiProperty({ minLength: 2, maxLength: 200 })
  @Transform(aparar) @IsString(textoValido) @MinLength(2, comprimentoMinimo(2)) @MaxLength(200, comprimentoMaximo(200))
  razao_social!: string;

  @opcional(200) @IsOptional() @Transform(aparar) @IsString(textoValido) @MaxLength(200, comprimentoMaximo(200))
  nome_fantasia?: string | null;

  @opcional(18) @IsOptional() @Transform(aparar) @IsString(textoValido) @MaxLength(18, comprimentoMaximo(18))
  cnpj?: string | null;

  @opcional(120) @IsOptional() @Transform(aparar) @IsString(textoValido) @MaxLength(120, comprimentoMaximo(120))
  contato?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 320, pattern: EMAIL.source })
  @IsOptional() @Transform(aparar) @IsString(textoValido) @MaxLength(320, comprimentoMaximo(320)) @Matches(EMAIL, padrao(EMAIL))
  email?: string | null;

  @opcional(30) @IsOptional() @Transform(aparar) @IsString(textoValido) @MaxLength(30, comprimentoMaximo(30))
  telefone?: string | null;

  @opcional(120) @IsOptional() @Transform(aparar) @IsString(textoValido) @MaxLength(120, comprimentoMaximo(120))
  cidade?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, enum: UFS })
  @IsOptional() @IsIn([...UFS], opcoes(UFS)) uf?: string | null;
}
