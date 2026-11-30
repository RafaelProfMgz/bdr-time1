import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";

const texto = (nullable = false) => ApiProperty({ type: String, nullable });

@ApiSchema({ name: "Erro" })
export class ErroPlanejamento {
  @ApiProperty({ example: "exige a permissão orcamento:criar" }) detail!: string;
}

@ApiSchema({ name: "ObraReferencia", description: "Obra candidata a referência, com os campos de projeto revisados (nulo = não identificado)." })
export class ObraReferenciaResposta {
  @ApiProperty({ type: "integer" }) id!: number;
  @texto() nome!: string;
  @texto() tipologia!: string;
  @texto(true) cidade!: string | null;
  @texto(true) uf!: string | null;
  @ApiProperty({ type: "integer", nullable: true }) ano!: number | null;
  @texto(true) area_m2!: string | null;
  @texto() status!: string;
  @texto(true) comprimento!: string | null;
  @texto(true) largura!: string | null;
  @texto(true) altura!: string | null;
  @texto(true) capacidade!: string | null;
  @texto(true) fundacao!: string | null;
  @texto(true) arquivo!: string | null;
}

@ApiSchema({ name: "CampoComparado" })
export class CampoComparadoResposta {
  @texto() campo!: string;
  @ApiProperty({ type: Number, description: "(valor da obra − valor do pedido) / pedido × 100" }) diferenca_pct!: number;
}

@ApiSchema({ name: "ObraSemelhante" })
export class ObraSemelhanteResposta {
  @ApiProperty({ type: () => ObraReferenciaResposta }) obra!: ObraReferenciaResposta;
  @ApiProperty({ type: "integer", minimum: 0, maximum: 100 }) similaridade!: number;
  @ApiProperty({ type: () => [CampoComparadoResposta] }) comparados!: CampoComparadoResposta[];
  @ApiProperty({ type: [String], description: "Campos do pedido sem valor na obra" }) ausentes!: string[];
}

const FATOR_FAIXA = "Faixa usada no pré-filtro: medidas entre valor ÷ fator e valor × fator. "
  + "Nulo = sem filtro de medida (toda a tipologia foi ranqueada).";

@ApiSchema({ name: "ObrasSemelhantes" })
export class ObrasSemelhantesResposta {
  @ApiProperty({ type: () => [ObraSemelhanteResposta] }) semelhantes!: ObraSemelhanteResposta[];
  @ApiPropertyOptional({ type: Number, nullable: true, description: FATOR_FAIXA }) fator_faixa?: number | null;
}

@ApiSchema({ name: "ChavesDoPedido-Output", description: "Chaves extraídas do pedido. Nulo = não informado (nunca é preenchido com estimativa)." })
export class ChavesDoPedidoResposta {
  @ApiProperty({ type: String, minLength: 1, maxLength: 80 }) tipologia!: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: "Área construída em m²" }) area?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) capacidade?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: "Em metros" }) comprimento?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: "Em metros" }) largura?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: "Em metros" }) altura?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, minLength: 1, maxLength: 80 }) fundacao?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, pattern: "^[A-Z]{2}$" }) uf?: string | null;
}

@ApiSchema({ name: "RespostaDoAssistente" })
export class RespostaDoAssistenteResposta {
  @ApiProperty({ type: () => [ObraSemelhanteResposta] }) semelhantes!: ObraSemelhanteResposta[];
  @ApiPropertyOptional({ type: Number, nullable: true, description: FATOR_FAIXA }) fator_faixa?: number | null;
  @ApiProperty({ type: String, description: "O que a IA entendeu do pedido, em uma ou duas frases" }) entendimento!: string;
  @ApiProperty({ type: () => ChavesDoPedidoResposta }) chaves!: ChavesDoPedidoResposta;
  @ApiProperty({
    type: String, nullable: true,
    description: "Descrição e dicas em markdown. Valores fora da base vêm marcados como (estimativa). "
      + "Nulo se a IA falhou nesta etapa (a lista continua válida).",
  }) resposta!: string | null;
  @texto() modelo!: string;
}
