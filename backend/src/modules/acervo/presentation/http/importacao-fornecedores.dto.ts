import { applyDecorators } from "@nestjs/common";
import { ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, ValidateNested } from "class-validator";
import { ACOES_DUPLICADO, type AcaoDuplicado, type CampoFornecedor } from "../../domain/importacao-fornecedores";
import { comprimentoMaximo, opcoes, textoValido } from "./mensagens.http";

const EDICAO_MAX = 400;
const editavel = () => applyDecorators(
  ApiPropertyOptional({ type: String, nullable: true, maxLength: EDICAO_MAX }),
  IsOptional(), IsString(textoValido), MaxLength(EDICAO_MAX, comprimentoMaximo(EDICAO_MAX)),
);

@ApiSchema({ name: "ValoresEditados", description: "Texto digitado na prévia, interpretado com as mesmas regras do arquivo. null ou vazio: limpa o campo" })
export class ValoresEditadosDto implements Partial<Record<CampoFornecedor, string | null>> {
  @editavel() razao_social?: string | null;
  @editavel() nome_fantasia?: string | null;
  @editavel() cnpj?: string | null;
  @editavel() contato?: string | null;
  @editavel() email?: string | null;
  @editavel() telefone?: string | null;
  @editavel() cidade?: string | null;
  @editavel() uf?: string | null;
  @editavel() ativo?: string | null;
}

@ApiSchema({ name: "EdicaoDaLinha" })
export class EdicaoDaLinhaDto {
  @ApiPropertyOptional({ type: ValoresEditadosDto, description: "Correções da linha. Editar desfaz a escolha de ignorar ou atualizar" })
  @IsOptional() @ValidateNested() @Type(() => ValoresEditadosDto)
  valores?: ValoresEditadosDto;

  @ApiPropertyOptional({ description: "true tira a linha da importação; false a devolve" })
  @IsOptional() @IsBoolean({ message: "Input should be a valid boolean" })
  excluida?: boolean;

  @ApiPropertyOptional({
    type: String, enum: ACOES_DUPLICADO, nullable: true,
    description: "Para CNPJ já cadastrado: ignorar a linha ou atualizar o cadastro (campos vazios não apagam nada). null desfaz a escolha",
  })
  @IsOptional() @IsIn([...ACOES_DUPLICADO], opcoes(ACOES_DUPLICADO))
  acao?: AcaoDuplicado | null;
}
