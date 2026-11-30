import { Type, Transform } from "class-transformer";
import { IsDefined, IsIn, IsObject, IsOptional, IsString, Length, Matches, MaxLength, ValidateNested } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { GRUPOS, type Endereco } from "../../domain/acesso";
import { IsPydanticValueError } from "../../../../infra/http/pydantic";

class EnderecoDto implements Endereco {
  @ApiProperty() @Matches(/^[0-9]{8}$/) cep!: string;
  @ApiProperty() @IsString() @Length(2, 200) logradouro!: string;
  @ApiProperty() @IsString() @Length(1, 20) numero!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsString() @MaxLength(100) complemento: string | null = null;
  @ApiProperty() @IsString() @Length(2, 120) bairro!: string;
  @ApiProperty() @IsString() @Length(2, 120) cidade!: string;
  @ApiProperty() @IsPydanticValueError({
    pattern: /^[A-Z]{2}$/,
    valido: (uf) => "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ").includes(uf),
    mensagem: "UF inexistente",
  })
  uf!: string;
}

export class EmpresaDto {
  @ApiProperty() @IsString() @Length(2, 200) nome!: string;
  @ApiPropertyOptional({ default: "free" }) @IsDefined() @IsString() @Length(1, 40) plano = "free";
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @Matches(/^[0-9]{14}$/) cnpj?: string | null;
  @ApiPropertyOptional({ type: EnderecoDto, nullable: true }) @IsOptional() @IsObject() @ValidateNested() @Type(() => EnderecoDto)
  endereco?: EnderecoDto | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsString() @MaxLength(20) termos_versao?: string | null;
}

export class MembroDto {
  @ApiProperty()
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim().toLowerCase() : value)
  @Matches(/^[^@\s]+@[^@\s]+\.[^@\s]+$/) @MaxLength(254) email!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsString() @MaxLength(200) nome?: string | null;
  @ApiProperty({ enum: GRUPOS }) @IsIn([...GRUPOS]) grupo!: string;
}
