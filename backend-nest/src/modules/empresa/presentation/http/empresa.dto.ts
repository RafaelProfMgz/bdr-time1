import { Type, Transform } from "class-transformer";
import { IsDefined, IsIn, IsObject, IsOptional, IsString, Length, Matches, MaxLength, ValidateNested } from "class-validator";
import { ApiExtraModels, ApiProperty, ApiPropertyOptional, ApiSchema, getSchemaPath } from "@nestjs/swagger";
import { GRUPOS, type Endereco } from "../../domain/acesso";
import { IsPydanticValueError } from "../../../../infra/http/pydantic";

const CEP = /^[0-9]{8}$/;
const UF = /^[A-Z]{2}$/;
const CNPJ = /^[0-9]{14}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

@ApiSchema({ name: "EnderecoEmpresa" })
class EnderecoDto implements Endereco {
  @ApiProperty({ description: "Só dígitos", pattern: CEP.source }) @Matches(CEP) cep!: string;
  @ApiProperty({ minLength: 2, maxLength: 200 }) @IsString() @Length(2, 200) logradouro!: string;
  @ApiProperty({ description: "Use S/N quando não houver", minLength: 1, maxLength: 20 }) @IsString() @Length(1, 20) numero!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 100 }) @IsOptional() @IsString() @MaxLength(100) complemento: string | null = null;
  @ApiProperty({ minLength: 2, maxLength: 120 }) @IsString() @Length(2, 120) bairro!: string;
  @ApiProperty({ minLength: 2, maxLength: 120 }) @IsString() @Length(2, 120) cidade!: string;
  @ApiProperty({ pattern: UF.source }) @IsPydanticValueError({
    pattern: UF,
    valido: (uf) => "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ").includes(uf),
    mensagem: "UF inexistente",
  })
  uf!: string;
}

@ApiExtraModels(EnderecoDto)
@ApiSchema({ name: "EmpresaIn" })
export class EmpresaDto {
  @ApiProperty({ minLength: 2, maxLength: 200 }) @IsString() @Length(2, 200) nome!: string;
  @ApiPropertyOptional({ type: String, default: "free", minLength: 1, maxLength: 40 }) @IsDefined() @IsString() @Length(1, 40) plano = "free";
  @ApiPropertyOptional({ type: String, nullable: true, pattern: CNPJ.source, description: "Só dígitos" }) @IsOptional() @Matches(CNPJ) cnpj?: string | null;
  @ApiPropertyOptional({ anyOf: [{ $ref: getSchemaPath(EnderecoDto) }, { type: "null" }] })
  @IsOptional() @IsObject() @ValidateNested() @Type(() => EnderecoDto)
  endereco?: EnderecoDto | null;
  @ApiPropertyOptional({
    type: String, nullable: true, maxLength: 20,
    description: "Versão dos termos de uso aceita no cadastro (GET /termos no front)",
  })
  @IsOptional() @IsString() @MaxLength(20) termos_versao?: string | null;
}

@ApiSchema({ name: "MembroIn" })
export class MembroDto {
  @ApiProperty({ maxLength: 254, pattern: EMAIL.source })
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim().toLowerCase() : value)
  @Matches(EMAIL) @MaxLength(254) email!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @IsOptional() @IsString() @MaxLength(200) nome?: string | null;
  @ApiProperty({ enum: GRUPOS }) @IsIn([...GRUPOS]) grupo!: string;
}
