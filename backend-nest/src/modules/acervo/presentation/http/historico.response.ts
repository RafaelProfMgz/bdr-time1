import { ApiProperty, ApiSchema } from "@nestjs/swagger";
import { Origem, STATUS_REVISAO } from "./precos.response";

const texto = () => ApiProperty({ type: String, nullable: true });
const inteiro = () => ApiProperty({ type: "integer", nullable: true });
const data = () => ApiProperty({ type: String, format: "date", nullable: true });
const status = () => ApiProperty({ enum: STATUS_REVISAO });
const origem = () => ApiProperty({ type: () => Origem });

@ApiSchema({ name: "ArmazemResumo" })
export class ArmazemResumoResposta {
  @ApiProperty({ type: "integer" }) id!: number;
  @inteiro() obra_id!: number | null;
  @texto() obra_nome!: string | null;
  @ApiProperty() obra_referencia!: string;
  @inteiro() ano!: number | null;
  @texto() parede!: string | null;
  @texto() vao!: string | null;
  @texto() comprimento!: string | null;
  @texto() projeto!: string | null;
  @texto() tipo!: string | null;
  @texto() produto!: string | null;
  @texto() area!: string | null;
  @texto() capacidade!: string | null;
  @texto() tipo_estaca!: string | null;
  @texto() peso_aco_total!: string | null;
  @texto() taxa_aco_m2!: string | null;
  @status() status!: string;
  @origem() origem!: Origem;
}

@ApiSchema({ name: "Parametro" })
export class ParametroResposta {
  @texto() grupo!: string | null;
  @ApiProperty() indicador!: string;
  @ApiProperty() chave!: string;
  @texto() valor!: string | null;
  @texto() valor_texto!: string | null;
  @status() status!: string;
  @ApiProperty({ type: "integer" }) coluna!: number;
}

@ApiSchema({ name: "ArmazemDetalhe" })
export class ArmazemDetalheResposta extends ArmazemResumoResposta {
  @ApiProperty({ type: [ParametroResposta] }) parametros!: ParametroResposta[];
}

@ApiSchema({ name: "Indicador" })
export class IndicadorResposta {
  @ApiProperty() fonte!: string;
  @texto() grupo!: string | null;
  @ApiProperty() indicador!: string;
  @ApiProperty() chave!: string;
  @texto() valor!: string | null;
  @texto() valor_texto!: string | null;
  @status() status!: string;
  @origem() origem!: Origem;
}

@ApiSchema({ name: "CustoCentro" })
export class CustoCentroResposta {
  @inteiro() ano!: number | null;
  @texto() familia_codigo!: string | null;
  @texto() familia!: string | null;
  @texto() centro_custo_codigo!: string | null;
  @texto() centro_custo_descricao!: string | null;
  @texto() orcado!: string | null;
  @texto() realizado!: string | null;
  @texto() comprometido!: string | null;
  @status() status!: string;
  @origem() origem!: Origem;
}

@ApiSchema({
  name: "ContagensObra",
  description: "Quanto de cada planilha está vinculado à obra (a ficha só mostra as abas com dado).",
})
export class ContagensObraResposta {
  @ApiProperty({ type: "integer" }) propostas!: number;
  @ApiProperty({ type: "integer" }) indicadores!: number;
  @ApiProperty({ type: "integer" }) custos!: number;
  @ApiProperty({ type: "integer" }) armazens!: number;
  @ApiProperty({ type: "integer" }) quantitativos!: number;
  @ApiProperty({ type: "integer" }) orcamento!: number;
  @ApiProperty({ type: "integer" }) mc_total!: number;
  @ApiProperty({ type: "integer" }) custo_sienge!: number;
}

@ApiSchema({ name: "HistoricoObra" })
export class HistoricoObraResposta {
  @ApiProperty({ type: "integer" }) obra_id!: number;
  @ApiProperty({ type: [IndicadorResposta] }) indicadores!: IndicadorResposta[];
  @ApiProperty({ type: [CustoCentroResposta] }) custos!: CustoCentroResposta[];
  @ApiProperty({ type: [ArmazemResumoResposta] }) armazens!: ArmazemResumoResposta[];
  @ApiProperty({ type: () => ContagensObraResposta }) contagens!: ContagensObraResposta;
  @ApiProperty() pode_ver_precos!: boolean;
}

@ApiSchema({ description: "Linha do Controle de Orçamentos vinculada à obra. Valores só com preco:ver." })
export class PropostaDaObra {
  @ApiProperty({ type: "integer" }) id!: number;
  @inteiro() ano!: number | null;
  @texto() numero!: string | null;
  @texto() codificacao!: string | null;
  @texto() cliente!: string | null;
  @texto() descricao!: string | null;
  @texto() municipio!: string | null;
  @texto() uf!: string | null;
  @data() solicitacao!: string | null;
  @data() entrega!: string | null;
  @data() data_fechamento!: string | null;
  @texto() status_orcamento!: string | null;
  @texto() revisao!: string | null;
  @texto() categoria!: string | null;
  @texto() segmento!: string | null;
  @texto() tipo!: string | null;
  @texto() prazo_contratado!: string | null;
  @texto() orcamentista!: string | null;
  @texto() area_m2!: string | null;
  @texto() aco_civil_kg!: string | null;
  @texto() aco_ca_kg!: string | null;
  @texto() concreto_m3!: string | null;
  @texto() pre_moldado_m3!: string | null;
  @texto() isopainel_m2!: string | null;
  @texto() venda!: string | null;
  @texto() custo_direto!: string | null;
  @texto() observacao!: string | null;
  @status() status!: string;
  @origem() origem!: Origem;
}

@ApiSchema({ name: "Quantitativo" })
export class QuantitativoResposta {
  @ApiProperty({ type: "integer" }) id!: number;
  @texto() unidade_construtiva!: string | null;
  @texto() etapa!: string | null;
  @texto() subetapa!: string | null;
  @texto() nivel!: string | null;
  @texto() item!: string | null;
  @ApiProperty() descricao!: string;
  @texto() codigo_gc!: string | null;
  @texto() unidade!: string | null;
  @texto() quantidade_orcada!: string | null;
  @texto() quantidade_projeto!: string | null;
  @texto() preco_unitario_orcado!: string | null;
  @texto() valor_orcado!: string | null;
  @texto() valor_projeto!: string | null;
  @texto() tipo_desvio!: string | null;
  @status() status!: string;
  @origem() origem!: Origem;
}

@ApiSchema({ name: "PaginaQuantitativos" })
export class PaginaQuantitativosResposta {
  @ApiProperty({ type: "integer" }) total!: number;
  @ApiProperty({ type: [QuantitativoResposta] }) itens!: QuantitativoResposta[];
  @ApiProperty() pode_ver_precos!: boolean;
}

@ApiSchema({ description: "Linha da planilha orçamentária. Custos e venda só com preco:ver." })
export class LinhaOrcamento {
  @ApiProperty({ type: "integer" }) id!: number;
  @texto() nivel!: string | null;
  @texto() item!: string | null;
  @texto() codigo_gc!: string | null;
  @ApiProperty() descricao!: string;
  @texto() unidade!: string | null;
  @texto() quantidade!: string | null;
  @texto() custo_unitario!: string | null;
  @texto() custo_total!: string | null;
  @texto() material!: string | null;
  @texto() mao_de_obra!: string | null;
  @texto() equipamento!: string | null;
  @texto() verbas!: string | null;
  @texto() eletromecanica!: string | null;
  @texto() venda_unitaria!: string | null;
  @texto() venda_total!: string | null;
  @texto() memorial_parametro!: string | null;
  @texto() memorial_unidade!: string | null;
  @texto() memorial_valor!: string | null;
  @texto() memorial_texto!: string | null;
  @status() status!: string;
  @origem() origem!: Origem;
}

@ApiSchema({ name: "PaginaOrcamento" })
export class PaginaOrcamentoResposta {
  @ApiProperty({ enum: ["orcamento", "mc_total", "custo_sienge"] }) fonte!: string;
  @ApiProperty({ type: "integer" }) total!: number;
  @ApiProperty({ type: [LinhaOrcamento] }) itens!: LinhaOrcamento[];
  @ApiProperty() pode_ver_precos!: boolean;
}
