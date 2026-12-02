import { ApiProperty } from "@nestjs/swagger";
import { CAMPOS_DA_OBRA, CAMPOS_EXTRAIDOS } from "../../domain/painel";

const percentual = (description: string) => ApiProperty({
  type: String, nullable: true, description: `${description} Uma casa decimal; null quando não há base para medir.`,
});
const decimal = (description: string) => ApiProperty({ type: String, nullable: true, description });

export class CoberturaDeCampo {
  @ApiProperty({ enum: [...CAMPOS_DA_OBRA, ...CAMPOS_EXTRAIDOS] }) campo!: string;
  @ApiProperty({ type: "integer", description: "Obras com o campo preenchido (extraídos: só valores revisados)." }) obras!: number;
  @percentual("Percentual das obras.") percentual!: string | null;
}

export class ConsistenciaDeUnidades {
  @ApiProperty({ type: "integer", description: "Itens de planilha de documentos vigentes." }) total!: number;
  @ApiProperty({ type: "integer", description: "Itens com unidade da lista de unidades conhecidas." }) conhecidas!: number;
  @percentual("Percentual dos itens.") percentual!: string | null;
}

export class AcessoAFonte {
  @ApiProperty({ type: "integer", description: "Itens de planilha e campos extraídos de documentos vigentes." }) total!: number;
  @ApiProperty({ type: "integer", description: "Com documento e aba/linha (planilha) ou página (PDF)." }) com_fonte!: number;
  @percentual("Percentual dos registros.") percentual!: string | null;
}

export class SituacaoDaRevisao {
  @ApiProperty({ type: "integer" }) total!: number;
  @ApiProperty({ type: "integer", description: "Aprovados ou corrigidos." }) revisados!: number;
  @ApiProperty({ type: "integer" }) pendentes!: number;
  @ApiProperty({ type: "integer" }) rejeitados!: number;
  @percentual("Percentual revisado.") percentual!: string | null;
}

export class MetricaDeBaseline {
  @ApiProperty({ enum: ["tempo_pesquisa", "arquivos_abertos", "etapas"] }) chave!: string;
  @ApiProperty() nome!: string;
  @ApiProperty() unidade!: string;
  @decimal("Sem o Traço (etapa 0.6). null = não medido.") antes!: string | null;
  @decimal("Com o Traço (etapa 6.3). null = não medido.") depois!: string | null;
}

export class BaselineDoPainel {
  @ApiProperty({ type: String, nullable: true, description: "Data da medição; null = não medido." }) medido_em!: string | null;
  @ApiProperty({ type: [MetricaDeBaseline] }) metricas!: MetricaDeBaseline[];
}

export class Painel {
  @ApiProperty({ type: "integer" }) obras!: number;
  @ApiProperty({ type: [CoberturaDeCampo] }) cobertura_campos!: CoberturaDeCampo[];
  @ApiProperty({ type: ConsistenciaDeUnidades }) unidades!: ConsistenciaDeUnidades;
  @ApiProperty({ type: AcessoAFonte }) fonte!: AcessoAFonte;
  @ApiProperty({ type: SituacaoDaRevisao }) revisao!: SituacaoDaRevisao;
  @ApiProperty({ type: BaselineDoPainel, description: "Métricas antes × depois de docs/metricas/baseline.json." })
  baseline!: BaselineDoPainel;
}
