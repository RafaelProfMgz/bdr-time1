/**
 * Central administrativa da plataforma: custo da AWS (Cost Explorer), uso (CloudWatch) e saúde.
 * Só leitura. Valor ausente é `null`, nunca zero presumido.
 */

/**
 * Serviços que o Traço usa, com o nome da dimensão SERVICE do Cost Explorer. A conta é compartilhada e
 * não aceita tag: o filtro por serviço tira o que o Traço não usa, mas outro projeto nos mesmos serviços
 * entra na soma. `CUSTO_SERVICOS` troca a lista.
 */
export const SERVICOS_DO_TRACO = [
  "Amazon Elastic Compute Cloud - Compute",
  "EC2 - Other",
  "Amazon Simple Storage Service",
  "Amazon Simple Queue Service",
  "Amazon Bedrock",
  "Amazon Transcribe",
  "Amazon EC2 Container Registry (ECR)",
  "AWS Secrets Manager",
  "Amazon Elastic Container Service",
  "Amazon Relational Database Service",
  "Amazon Elastic File System",
  "Amazon Elastic Load Balancing",
  "Amazon Virtual Private Cloud",
  "AmazonCloudWatch",
  "AWS Cost Explorer",
] as const;

/** O que entra na soma do custo. Todos os critérios valem juntos (E). */
export interface FiltroDeCusto {
  servicos: readonly string[];
  /** Regiões da AWS (dimensão REGION). Vazio = todas. */
  regioes: readonly string[];
  /** Tag de alocação de custo, ativada no Billing. Sem ela, o filtro é por serviço e região. */
  tag?: { chave: string; valor: string };
}

/** Aviso da tela: diz o que foi filtrado e o limite que sobra. */
export function avisoDoFiltro(filtro: FiltroDeCusto) {
  const base = "Custo de uso bruto, antes dos créditos da AWS";
  if (filtro.tag) return `${base}, só dos recursos com a tag ${filtro.tag.chave}=${filtro.tag.valor}.`;
  const regioes = filtro.regioes.length ? ` na região ${filtro.regioes.join(", ")}` : "";
  return `${base}, dos serviços que o Traço usa${regioes}. A conta AWS é compartilhada: outro projeto nos mesmos `
    + "serviços e região entra na soma. Para somar só o Traço, ative a tag de custo (CUSTO_TAG, infra/README-ADMIN.md).";
}

/** Uma linha do Cost Explorer: custo de um serviço num dia. `estimado` = a AWS ainda não fechou o dia. */
export interface CustoDiario {
  data: string;
  servico: string;
  valor: string;
  moeda: string;
  estimado: boolean;
}

/** Dia e mês em UTC, como o Cost Explorer usa. */
export function periodoDoMes(agora: Date) {
  const hoje = agora.toISOString().slice(0, 10);
  const inicio = `${hoje.slice(0, 8)}01`;
  const fim = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
  const amanha = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate() + 1))
    .toISOString().slice(0, 10);
  const trintaDias = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate() - 29))
    .toISOString().slice(0, 10);
  return { hoje, inicio, fim, amanha, consultaDesde: trintaDias < inicio ? trintaDias : inicio };
}

/** Soma em centavos de milésimo para não acumular erro de ponto flutuante. */
const ESCALA = 1_000_000;
const paraInteiro = (valor: string) => Math.round(Number(valor) * ESCALA);
const paraTexto = (inteiro: number) => (inteiro / ESCALA).toFixed(2);

/**
 * Totais do mês, por serviço e por dia. O Cost Explorer omite o dia sem custo; como ele respondeu pelo período
 * todo (de `consultaDesde` até hoje), esse dia entra com 0.00 de fato, não presumido.
 */
export function resumirCustos(linhas: CustoDiario[], agora: Date) {
  const { inicio, consultaDesde, hoje } = periodoDoMes(agora);
  const porServico = new Map<string, number>();
  const porDia = new Map<string, { total: number; estimado: boolean }>();
  for (let dia = new Date(`${consultaDesde}T00:00:00Z`); dia.toISOString().slice(0, 10) <= hoje; dia.setUTCDate(dia.getUTCDate() + 1)) {
    porDia.set(dia.toISOString().slice(0, 10), { total: 0, estimado: false });
  }
  let totalDoMes = 0;
  for (const linha of linhas) {
    const valor = paraInteiro(linha.valor);
    const dia = porDia.get(linha.data) ?? { total: 0, estimado: false };
    porDia.set(linha.data, { total: dia.total + valor, estimado: dia.estimado || linha.estimado });
    if (linha.data >= inicio) {
      totalDoMes += valor;
      porServico.set(linha.servico, (porServico.get(linha.servico) ?? 0) + valor);
    }
  }
  return {
    moeda: linhas[0]?.moeda ?? "USD",
    total_do_mes: paraTexto(totalDoMes),
    por_servico: [...porServico].filter(([, valor]) => paraTexto(valor) !== "0.00").sort(([, a], [, b]) => b - a)
      .map(([servico, valor]) => ({ servico, total: paraTexto(valor) })),
    diario: [...porDia].sort(([a], [b]) => a.localeCompare(b))
      .map(([data, { total, estimado }]) => ({ data, total: paraTexto(total), estimado })),
  };
}

/** Percentual com uma casa, como texto; `null` sem base. */
export function percentual(parte: string | null, total: string | null): string | null {
  if (parte === null || total === null || Number(total) <= 0) return null;
  return ((Math.round(Number(parte) * 1000 / Number(total))) / 10).toFixed(1);
}

/** Nome da fila a partir da URL do SQS; a DLQ segue o padrão `<fila>-dlq` do Terraform. */
export function filasDaUrl(url: string | undefined) {
  if (!url) return null;
  const nome = new URL(url).pathname.split("/").filter(Boolean).at(-1);
  if (!nome) return null;
  return { fila: nome, dlq: `${nome}-dlq`, dlqUrl: url.replace(/\/[^/]+\/?$/, `/${nome}-dlq`) };
}

export type Estatistica = "Average" | "Sum" | "Maximum";

/** Uma métrica do CloudWatch monitorada na central. */
export interface MetricaMonitorada {
  chave: string;
  nome: string;
  unidade: string;
  regiao: "aws" | "bedrock";
  namespace: string;
  metrica: string;
  dimensoes: Record<string, string>;
  estatistica: Estatistica;
  /** Segundos por ponto. */
  periodo: number;
  /** Janela consultada, em horas. */
  janelaHoras: number;
  /** Divisor para exibir (ex.: bytes → GiB). */
  divisor?: number;
}

export interface ContextoDeMonitoramento {
  instanciaEc2?: string;
  fila?: string;
  dlq?: string;
  bucket: string;
  modeloBedrock: string;
}

const GIB = 1024 ** 3;

/** O que a central mostra em "Uso". Cada métrica só entra quando o recurso está configurado. */
export function metricasMonitoradas(c: ContextoDeMonitoramento): MetricaMonitorada[] {
  const metricas: MetricaMonitorada[] = [];
  if (c.instanciaEc2) {
    const dimensoes = { InstanceId: c.instanciaEc2 };
    metricas.push(
      { chave: "ec2_cpu", nome: "CPU do servidor", unidade: "%", regiao: "aws", namespace: "AWS/EC2",
        metrica: "CPUUtilization", dimensoes, estatistica: "Average", periodo: 300, janelaHoras: 24 },
      { chave: "ec2_rede_saida", nome: "Rede de saída do servidor", unidade: "GiB", regiao: "aws", namespace: "AWS/EC2",
        metrica: "NetworkOut", dimensoes, estatistica: "Sum", periodo: 3600, janelaHoras: 24, divisor: GIB },
    );
  }
  if (c.fila) {
    const dimensoes = { QueueName: c.fila };
    metricas.push(
      { chave: "fila_enviadas", nome: "Documentos enfileirados", unidade: "mensagens", regiao: "aws", namespace: "AWS/SQS",
        metrica: "NumberOfMessagesSent", dimensoes, estatistica: "Sum", periodo: 3600, janelaHoras: 24 },
      { chave: "fila_concluidas", nome: "Documentos processados", unidade: "mensagens", regiao: "aws", namespace: "AWS/SQS",
        metrica: "NumberOfMessagesDeleted", dimensoes, estatistica: "Sum", periodo: 3600, janelaHoras: 24 },
      { chave: "fila_idade", nome: "Mensagem mais antiga na fila", unidade: "s", regiao: "aws", namespace: "AWS/SQS",
        metrica: "ApproximateAgeOfOldestMessage", dimensoes, estatistica: "Maximum", periodo: 300, janelaHoras: 24 },
    );
  }
  if (c.dlq) {
    metricas.push({ chave: "dlq_visiveis", nome: "Falhas na fila (DLQ)", unidade: "mensagens", regiao: "aws",
      namespace: "AWS/SQS", metrica: "ApproximateNumberOfMessagesVisible", dimensoes: { QueueName: c.dlq },
      estatistica: "Maximum", periodo: 3600, janelaHoras: 24 });
  }
  const bucket = (tipo: string) => ({ BucketName: c.bucket, StorageType: tipo });
  metricas.push(
    { chave: "s3_tamanho", nome: "Documentos armazenados", unidade: "GiB", regiao: "aws", namespace: "AWS/S3",
      metrica: "BucketSizeBytes", dimensoes: bucket("StandardStorage"), estatistica: "Average", periodo: 86400,
      janelaHoras: 24 * 7, divisor: GIB },
    { chave: "s3_objetos", nome: "Arquivos no bucket", unidade: "arquivos", regiao: "aws", namespace: "AWS/S3",
      metrica: "NumberOfObjects", dimensoes: bucket("AllStorageTypes"), estatistica: "Average", periodo: 86400,
      janelaHoras: 24 * 7 },
  );
  const modelo = { ModelId: c.modeloBedrock };
  metricas.push(
    { chave: "bedrock_chamadas", nome: "Chamadas ao modelo de IA", unidade: "chamadas", regiao: "bedrock",
      namespace: "AWS/Bedrock", metrica: "Invocations", dimensoes: modelo, estatistica: "Sum", periodo: 3600, janelaHoras: 24 },
    { chave: "bedrock_tokens_entrada", nome: "Tokens de entrada da IA", unidade: "tokens", regiao: "bedrock",
      namespace: "AWS/Bedrock", metrica: "InputTokenCount", dimensoes: modelo, estatistica: "Sum", periodo: 3600, janelaHoras: 24 },
    { chave: "bedrock_tokens_saida", nome: "Tokens de saída da IA", unidade: "tokens", regiao: "bedrock",
      namespace: "AWS/Bedrock", metrica: "OutputTokenCount", dimensoes: modelo, estatistica: "Sum", periodo: 3600, janelaHoras: 24 },
  );
  return metricas;
}

/** Valor de métrica para exibir: até duas casas, como texto. */
export function valorDeMetrica(valor: number, divisor = 1) {
  const ajustado = valor / divisor;
  return (Math.round(ajustado * 100) / 100).toFixed(2).replace(/\.?0+$/, "") || "0";
}

/** Status de uma dependência na aba "Saúde". */
export type StatusDoComponente = "ok" | "falha" | "nao_configurado";

export const NAO_PERMITIDO = "A central administrativa é restrita à equipe da plataforma";
