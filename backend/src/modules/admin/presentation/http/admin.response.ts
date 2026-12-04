import { ApiProperty } from "@nestjs/swagger";

const decimal = (description: string, nullable = true) => ApiProperty({ type: String, nullable, description });
const instante = (description: string) => ApiProperty({ type: String, format: "date-time", description });

export class CustoDoMes {
  @ApiProperty({ type: String, format: "date", description: "Primeiro dia do mês (UTC)." }) inicio!: string;
  @ApiProperty({ type: String, format: "date", description: "Hoje (UTC); o dia corrente ainda é parcial." }) ate!: string;
  @decimal("Custo de uso do mês até agora, antes dos créditos, duas casas. null = Cost Explorer indisponível.") total!: string | null;
  @decimal("Custo até agora mais a previsão da AWS para o resto do mês. null = sem histórico para prever.")
  previsao_fim_do_mes!: string | null;
  @decimal("Orçamento mensal de CUSTO_ORCAMENTO_MENSAL_USD. null = não configurado.") orcamento!: string | null;
  @decimal("Percentual do orçamento já gasto, uma casa. null sem orçamento.") percentual_orcamento!: string | null;
  @decimal("Percentual do orçamento que a previsão atinge, uma casa. null sem orçamento ou previsão.")
  percentual_previsao!: string | null;
}

export class CustoPorServico {
  @ApiProperty({ description: "Nome do serviço no Cost Explorer." }) servico!: string;
  @decimal("Custo do mês até agora, duas casas.", false) total!: string;
}

export class CustoDoDia {
  @ApiProperty({ type: String, format: "date" }) data!: string;
  @decimal("Custo do dia, duas casas.", false) total!: string;
  @ApiProperty({ description: "true enquanto a AWS não fecha o dia (valor ainda pode mudar)." }) estimado!: boolean;
}

export class CustosDaPlataforma {
  @ApiProperty({ description: "false quando o Cost Explorer não respondeu; os valores vêm null ou vazios." })
  disponivel!: boolean;
  @ApiProperty({ type: String, nullable: true, description: "Por que os custos não estão disponíveis." })
  motivo!: string | null;
  @instante("Quando os custos foram lidos da AWS.") atualizado_em!: string;
  @instante("Quando a central volta a consultar a AWS (cache de CUSTO_CACHE_MINUTOS).") proxima_atualizacao!: string;
  @ApiProperty({ example: "USD" }) moeda!: string;
  @ApiProperty({ description: "Limite do filtro: a conta AWS é compartilhada." }) aviso!: string;
  @ApiProperty({ type: [String], description: "Serviços somados (dimensão SERVICE do Cost Explorer)." })
  servicos_filtrados!: string[];
  @ApiProperty({ type: CustoDoMes }) mes!: CustoDoMes;
  @ApiProperty({ type: [CustoPorServico], description: "Do maior para o menor; serviços sem custo ficam de fora." })
  por_servico!: CustoPorServico[];
  @ApiProperty({ type: [CustoDoDia], description: "Últimos 30 dias (ou desde o dia 1, se for antes)." })
  diario!: CustoDoDia[];
}

export class PontoDaSerie {
  @instante("Início do período do ponto.") instante!: string;
  @decimal("Valor na unidade da métrica, até duas casas.", false) valor!: string;
}

export class MetricaDeUso {
  @ApiProperty() chave!: string;
  @ApiProperty() nome!: string;
  @ApiProperty({ example: "%" }) unidade!: string;
  @ApiProperty({ type: "integer", description: "Horas consultadas." }) janela_horas!: number;
  @ApiProperty({ enum: ["soma", "ultimo"], description: "soma = total da janela; ultimo = ponto mais recente." })
  resumo_tipo!: string;
  @decimal("Resumo da métrica. null = sem dado no período.") resumo!: string | null;
  @ApiProperty({ type: [PontoDaSerie] }) serie!: PontoDaSerie[];
}

export class UsoDaPlataforma {
  @ApiProperty() disponivel!: boolean;
  @ApiProperty({ type: String, nullable: true }) motivo!: string | null;
  @instante("Quando as métricas foram lidas do CloudWatch.") atualizado_em!: string;
  @ApiProperty({ type: [MetricaDeUso] }) metricas!: MetricaDeUso[];
}

export class ComponenteDeSaude {
  @ApiProperty() chave!: string;
  @ApiProperty() nome!: string;
  @ApiProperty({ enum: ["ok", "falha", "nao_configurado"] }) status!: string;
  @ApiProperty({ type: "integer", nullable: true, description: "Tempo de resposta da sonda." }) latencia_ms!: number | null;
  @ApiProperty({ type: String, nullable: true }) detalhe!: string | null;
}

export class EstadoDaFila {
  @ApiProperty({ type: "integer", nullable: true, description: "Documentos esperando o worker." }) pendentes!: number | null;
  @ApiProperty({ type: "integer", nullable: true, description: "Documentos sendo processados agora." })
  em_processamento!: number | null;
  @ApiProperty({ type: "integer", nullable: true }) atrasadas!: number | null;
  @ApiProperty({ type: "integer", nullable: true, description: "Mensagens que falharam 3 vezes (DLQ)." })
  falhas_dlq!: number | null;
}

export class SaudeDaPlataforma {
  @instante("Quando as sondas rodaram.") verificado_em!: string;
  @ApiProperty({ type: [ComponenteDeSaude] }) componentes!: ComponenteDeSaude[];
  @ApiProperty({ type: EstadoDaFila, nullable: true, description: "null = fila não configurada ou sem resposta." })
  fila!: EstadoDaFila | null;
}
