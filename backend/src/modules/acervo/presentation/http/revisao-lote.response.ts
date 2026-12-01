import { ApiProperty } from "@nestjs/swagger";
import { ALERTAS } from "../../domain/revisao-lote";

const texto = () => ApiProperty({ type: String, nullable: true });

export class ResumoAba {
  @ApiProperty({ type: "integer" }) documento_id!: number;
  @ApiProperty() nome_arquivo!: string;
  @ApiProperty() aba!: string;
  @ApiProperty({ type: "integer" }) total!: number;
  @ApiProperty({ type: "integer" }) pendentes!: number;
  @ApiProperty({ type: "integer" }) aprovados!: number;
  @ApiProperty({ type: "integer" }) corrigidos!: number;
  @ApiProperty({ type: "integer" }) rejeitados!: number;
  @ApiProperty({ type: "integer", description: "Linhas pendentes com ao menos um alerta." }) com_alerta!: number;
}

export class PaginaAbas {
  @ApiProperty({ type: "integer" }) total!: number;
  @ApiProperty({ type: [ResumoAba] }) itens!: ResumoAba[];
}

export class LinhaDaAba {
  @ApiProperty({ enum: ["preco", "item"], description: "Tabela de origem: preço de referência ou item da planilha." }) tabela!: string;
  @ApiProperty({ type: "integer" }) id!: number;
  @ApiProperty({ type: "integer" }) linha!: number;
  @ApiProperty() descricao!: string;
  @texto() unidade!: string | null;
  @texto() valor!: string | null;
  @texto() quantidade!: string | null;
  @texto() total!: string | null;
  @ApiProperty({ enum: ["pendente", "aprovado", "corrigido", "rejeitado"] }) status!: string;
  @ApiProperty({ type: [String], enum: [...ALERTAS] }) alertas!: string[];
}

export class DetalheDaAba {
  @ApiProperty({ type: ResumoAba }) resumo!: ResumoAba;
  @ApiProperty({ type: [LinhaDaAba], description: "Linhas pendentes com alerta (até 200)." }) linhas_com_alerta!: LinhaDaAba[];
  @ApiProperty({ type: [LinhaDaAba], description: "Amostra espaçada das linhas pendentes sem alerta." }) amostra!: LinhaDaAba[];
}

export class AprovacaoDaAba {
  @ApiProperty({ type: "integer" }) documento_id!: number;
  @ApiProperty() aba!: string;
  @ApiProperty({ type: "integer" }) aprovadas!: number;
  @ApiProperty({ type: "integer", description: "Linhas pendentes com alerta que ficaram de fora." }) ignoradas_com_alerta!: number;
}
