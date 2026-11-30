import { ApiProperty, ApiSchema } from "@nestjs/swagger";

const texto = () => ApiProperty({ type: String, nullable: true });
const inteiro = () => ApiProperty({ type: "integer", nullable: true });
const data = () => ApiProperty({ type: String, format: "date", nullable: true });

@ApiSchema({ name: "ObraResumo" })
export class ObraResumoResposta {
  @ApiProperty({ type: "integer" }) id!: number;
  @ApiProperty() nome!: string;
  @ApiProperty() tipologia!: string;
  @texto() cidade!: string | null;
  @texto() uf!: string | null;
  @inteiro() ano!: number | null;
  @texto() area_m2!: string | null;
  @ApiProperty() status!: string;
}

@ApiSchema({ name: "DocumentoResumo" })
export class DocumentoResumoResposta {
  @ApiProperty({ type: "integer" }) id!: number;
  @ApiProperty() nome_arquivo!: string;
  @texto() disciplina!: string | null;
  @texto() revisao!: string | null;
  @ApiProperty() status!: string;
}

@ApiSchema({ name: "LinhaDaObra" })
export class LinhaDaObraResposta {
  @ApiProperty() nome_arquivo!: string;
  @texto() revisao!: string | null;
  @ApiProperty() aba!: string;
  @ApiProperty({ type: "integer" }) linha!: number;
  @ApiProperty() id!: string;
  @ApiProperty() descricao!: string;
  @texto() unidade!: string | null;
  @texto() quantidade!: string | null;
  @texto() custo_unitario!: string | null;
}

@ApiSchema({ name: "ObraDetalhe" })
export class ObraDetalheResposta extends ObraResumoResposta {
  @ApiProperty({ type: [DocumentoResumoResposta] }) documentos!: DocumentoResumoResposta[];
  @ApiProperty({ type: [LinhaDaObraResposta] }) itens!: LinhaDaObraResposta[];
  @inteiro() proximo_offset!: number | null;
  @ApiProperty() pode_ver_precos!: boolean;
}

@ApiSchema({
  description: "Obra candidata a referência, com os campos de projeto revisados (nulo = não identificado).",
})
export class ObraReferencia extends ObraResumoResposta {
  @texto() comprimento!: string | null;
  @texto() largura!: string | null;
  @texto() altura!: string | null;
  @texto() capacidade!: string | null;
  @texto() fundacao!: string | null;
  @texto() arquivo!: string | null;
}

@ApiSchema({ name: "ObraReferenciaDetalhe" })
export class ObraReferenciaDetalheResposta extends ObraReferencia {
  @ApiProperty({ type: [LinhaDaObraResposta] }) itens!: LinhaDaObraResposta[];
  @ApiProperty() pode_ver_precos!: boolean;
}

@ApiSchema({ name: "OrcamentoResumo" })
export class OrcamentoResumoResposta {
  @ApiProperty({ type: String, format: "uuid" }) id!: string;
  @ApiProperty({ type: String, nullable: false }) codigo!: string;
  @ApiProperty({ type: String, nullable: false }) titulo!: string;
  @ApiProperty({ type: String, nullable: false }) status!: string;
  @ApiProperty({ type: String, format: "date-time" }) criado_em!: string;
  @texto() total!: string | null;
  @ApiProperty({ type: String, nullable: true, required: false }) autor?: string | null;
  @ApiProperty({ type: "integer", default: 0, required: false }) n_itens?: number;
  @ApiProperty({ type: "integer", default: 0, required: false }) itens_sem_custo?: number;
  @ApiProperty({ type: String, nullable: true, required: false }) cliente?: string | null;
}

@ApiSchema({ name: "OrcamentosRecentes" })
export class OrcamentosRecentesResposta {
  @ApiProperty({ type: [OrcamentoResumoResposta] }) orcamentos!: OrcamentoResumoResposta[];
  @ApiProperty() pode_ver_precos!: boolean;
}

@ApiSchema({ description: "Orçamento visto pelo painel comercial. Campo sem dado no banco vem nulo." })
export class PropostaComercial {
  @ApiProperty({ type: String, format: "uuid" }) id!: string;
  @ApiProperty({ type: "integer" }) ano!: number;
  @ApiProperty() numero!: string;
  @texto() cliente!: string | null;
  @texto() obra!: string | null;
  @texto() municipio!: string | null;
  @texto() estado!: string | null;
  @ApiProperty() status!: string;
  @texto() categoria!: string | null;
  @texto() orcamentista!: string | null;
  @ApiProperty({ type: String, format: "date" }) solicitacao!: string;
  @data() entrega!: string | null;
  @texto() area!: string | null;
  @texto() concreto!: string | null;
  @texto() aco!: string | null;
}
