import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import { ENTIDADES, TAMANHO_MAXIMO_ARQUIVO } from "../../domain/arquivo";

/** Só descreve o corpo no OpenAPI: a leitura e os erros 422 vêm de `arquivos.schema.ts`. */
@ApiSchema({ name: "NovoArquivo" })
export class NovoArquivoDto {
  @ApiProperty({ minLength: 1, maxLength: 255 }) nome_arquivo!: string;
  @ApiProperty({ type: "integer", minimum: 1, maximum: TAMANHO_MAXIMO_ARQUIVO }) tamanho_bytes!: number;
  @ApiProperty({ pattern: "^[0-9a-f]{64}$" }) sha256!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 120 }) content_type?: string | null;
  @ApiProperty({ enum: ENTIDADES }) entidade!: string;
  @ApiProperty({ minLength: 1, maxLength: 40 }) entidade_id!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 80 }) disciplina?: string | null;
}
