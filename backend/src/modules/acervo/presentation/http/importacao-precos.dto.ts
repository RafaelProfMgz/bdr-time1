import { applyDecorators } from "@nestjs/common";
import { ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateNested } from "class-validator";
import { ACOES_CONFLITO, CONVENCOES, type AcaoConflito, type CampoPreco, type Convencao } from "../../domain/importacao-precos";
import { comprimentoMaximo, comprimentoMinimo, opcoes, padrao, textoValido } from "./mensagens.http";

const EDICAO_MAX = 400;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const INSUMO = /^(novo|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const aparar = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;

const editavel = () => applyDecorators(
  ApiPropertyOptional({ type: String, nullable: true, maxLength: EDICAO_MAX }),
  IsOptional(), IsString(textoValido), MaxLength(EDICAO_MAX, comprimentoMaximo(EDICAO_MAX)),
);

@ApiSchema({
  name: "ValoresDoPrecoEditados",
  description: "Texto digitado na prévia, interpretado com as mesmas regras do arquivo (incluindo a convenção decimal). null ou vazio: limpa o campo",
})
export class ValoresDoPrecoEditadosDto implements Partial<Record<CampoPreco, string | null>> {
  @editavel() descricao?: string | null;
  @editavel() unidade?: string | null;
  @editavel() preco_unitario?: string | null;
  @editavel() categoria?: string | null;
  @editavel() centro_custo_codigo?: string | null;
  @editavel() quantidade?: string | null;
  @editavel() referencia?: string | null;
  @editavel() codigo_insumo?: string | null;
  @editavel() fornecedor?: string | null;
  @editavel() codigo_no_fornecedor?: string | null;
  @editavel() vigente_desde?: string | null;
  @editavel() moeda?: string | null;
}

@ApiSchema({ name: "EdicaoDaLinhaDePreco" })
export class EdicaoDaLinhaDePrecoDto {
  @ApiPropertyOptional({ type: ValoresDoPrecoEditadosDto, description: "Correções da linha. Corrigir desfaz a conferência e a escolha de manter ou substituir" })
  @IsOptional() @ValidateNested() @Type(() => ValoresDoPrecoEditadosDto)
  valores?: ValoresDoPrecoEditadosDto;

  @ApiPropertyOptional({ description: "true tira a linha da importação; false a devolve" })
  @IsOptional() @IsBoolean({ message: "Input should be a valid boolean" })
  excluida?: boolean;

  @ApiPropertyOptional({ description: "Confirma que o zero explícito ou o valor ambíguo foi conferido" })
  @IsOptional() @IsBoolean({ message: "Input should be a valid boolean" })
  conferido?: boolean;

  @ApiPropertyOptional({
    type: String, nullable: true, pattern: INSUMO.source,
    description: "Modo fornecedor: id do insumo do catálogo associado à linha, ou \"novo\" para aprovar um insumo novo. null desfaz",
  })
  @IsOptional() @IsString(textoValido) @Matches(INSUMO, padrao(INSUMO))
  insumo?: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true, description: "Modo fornecedor: fornecedor cadastrado associado à linha. null desfaz" })
  @IsOptional() @IsString(textoValido) @Matches(UUID, padrao(UUID))
  fornecedor_id?: string | null;

  @ApiPropertyOptional({
    type: String, enum: ACOES_CONFLITO, nullable: true,
    description: "Preço diferente já cadastrado na mesma vigência: manter o atual ou substituir (exige justificativa). null desfaz",
  })
  @IsOptional() @IsIn([...ACOES_CONFLITO], opcoes(ACOES_CONFLITO))
  acao?: AcaoConflito | null;

  @ApiPropertyOptional({ type: String, nullable: true, minLength: 5, maxLength: 500, description: "Motivo da substituição, gravado na auditoria" })
  @IsOptional() @Transform(aparar) @IsString(textoValido) @MinLength(5, comprimentoMinimo(5)) @MaxLength(500, comprimentoMaximo(500))
  justificativa?: string | null;
}

@ApiSchema({ name: "ParametrosDaImportacaoDePrecos", description: "Escolhas do revisor para o lote inteiro. Campo ausente fica como está; null limpa" })
export class ParametrosDaImportacaoDePrecosDto {
  @ApiPropertyOptional({ type: String, enum: CONVENCOES, nullable: true, description: "virgula: 1.234,56; ponto: 1,234.56. Trocar desfaz as conferências" })
  @IsOptional() @IsIn([...CONVENCOES], opcoes(CONVENCOES))
  convencao_decimal?: Convencao | null;

  @ApiPropertyOptional({ type: String, enum: ["BRL"], nullable: true, description: "Confirmação de que os valores estão em reais. Obrigatória para confirmar" })
  @IsOptional() @IsIn(["BRL"], opcoes(["BRL"]))
  moeda?: "BRL" | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true, description: "Modo fornecedor: fornecedor das linhas sem fornecedor próprio" })
  @IsOptional() @IsString(textoValido) @Matches(UUID, padrao(UUID))
  fornecedor_id?: string | null;

  @ApiPropertyOptional({ type: String, format: "date", nullable: true, description: "Modo fornecedor: vigência das linhas sem vigência própria" })
  @IsOptional() @IsString(textoValido) @Matches(DATA, padrao(DATA))
  vigente_desde?: string | null;

  @ApiPropertyOptional({
    type: "object", additionalProperties: { type: "string", nullable: true },
    description: "Chave da categoria na planilha (\"\" para vazia) -> categoria do destino; null desfaz a associação",
  })
  @IsOptional() @IsObject()
  categorias?: Record<string, string | null>;
}
