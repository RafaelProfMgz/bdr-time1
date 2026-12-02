import { ApiExtraModels, ApiProperty, ApiSchema, getSchemaPath } from "@nestjs/swagger";

export const STATUS_REVISAO = ["pendente", "aprovado", "corrigido", "rejeitado"];

const texto = () => ApiProperty({ type: String, nullable: true });

export class Origem {
  @ApiProperty({ type: "integer" }) documento_id!: number;
  @ApiProperty() nome_arquivo!: string;
  @ApiProperty() aba!: string;
  @ApiProperty({ type: "integer" }) linha!: number;
  @ApiProperty({ type: "integer", nullable: true, required: false }) coluna?: number | null;
}

@ApiSchema({ name: "OrigemDaImportacao", description: "Lote de importação de planilha de onde veio o preço histórico" })
export class OrigemDaImportacao {
  @ApiProperty({ format: "uuid" }) lote_id!: string;
  @ApiProperty() nome_arquivo!: string;
  @ApiProperty({ type: String, nullable: true, description: "Aba do Excel; null no CSV" }) aba!: string | null;
  @ApiProperty({ type: "integer" }) linha!: number;
}

@ApiExtraModels(Origem, OrigemDaImportacao)
export class PrecoReferencia {
  @ApiProperty({ type: "integer", nullable: true }) id!: number | null;
  @ApiProperty({ enum: ["planilha", "fornecedor"] }) fonte!: string;
  @texto() categoria!: string | null;
  @texto() centro_custo_codigo!: string | null;
  @ApiProperty() descricao!: string;
  @texto() unidade!: string | null;
  @texto() preco_unitario!: string | null;
  @texto() quantidade!: string | null;
  @texto() fornecedor!: string | null;
  @ApiProperty({ type: String, format: "date", nullable: true }) vigente_desde!: string | null;
  @ApiProperty({ enum: STATUS_REVISAO, nullable: true }) status!: string | null;
  @ApiProperty({ anyOf: [{ $ref: getSchemaPath(Origem) }, { type: "null" }] }) origem!: Origem | null;
  @ApiProperty({
    anyOf: [{ $ref: getSchemaPath(OrigemDaImportacao) }, { type: "null" }], required: false,
    description: "Preço histórico importado por planilha: o lote e a linha. null nos demais",
  }) importacao?: OrigemDaImportacao | null;
}

export class PaginaPrecos {
  @ApiProperty({ type: "integer" }) total!: number;
  @ApiProperty({ type: [PrecoReferencia] }) itens!: PrecoReferencia[];
}

@ApiSchema({ description: "Uma célula da linha de origem na planilha: o cabeçalho da coluna e o valor como está." })
export class CelulaOrigem {
  @ApiProperty({ type: "integer" }) coluna!: number;
  @texto() cabecalho!: string | null;
  @ApiProperty({
    anyOf: [{ type: "string" }, { type: "number" }, { type: "integer" }, { type: "boolean" }, { type: "null" }],
  }) valor!: string | number | boolean | null;
}

export class RevisaoRegistrada {
  @ApiProperty() acao!: string;
  @texto() usuario!: string | null;
  @ApiProperty({ type: String, format: "date-time" }) em!: string;
  @texto() justificativa!: string | null;
  @ApiProperty({ type: "object", additionalProperties: true, nullable: true }) antes!: object | null;
  @ApiProperty({ type: "object", additionalProperties: true, nullable: true }) depois!: object | null;
}

export class PrecoDetalhe extends PrecoReferencia {
  @texto() revisado_por!: string | null;
  @ApiProperty({ type: String, format: "date-time", nullable: true }) revisado_em!: string | null;
  @ApiProperty({ type: [CelulaOrigem] }) linha_planilha!: CelulaOrigem[];
  @ApiProperty({ type: [RevisaoRegistrada] }) revisoes!: RevisaoRegistrada[];
}
