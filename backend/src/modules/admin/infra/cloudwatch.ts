import { CloudWatchClient, GetMetricDataCommand, type MetricDataQuery } from "@aws-sdk/client-cloudwatch";
import type { MetricaMonitorada } from "../domain/admin";
import type { FonteDeMetricas, PontoDeMetrica } from "../application/portas";

const TEMPO_LIMITE_MS = 10_000;

/**
 * Uma chamada GetMetricData por região e janela. O CloudWatch cobra por métrica consultada
 * (US$ 0,01 a cada mil), e o serviço guarda o resultado por um minuto.
 */
export class CloudWatchMetricas implements FonteDeMetricas {
  constructor(private readonly clientes: Record<MetricaMonitorada["regiao"], CloudWatchClient>) {}

  async consultar(metricas: MetricaMonitorada[], fim: Date) {
    const grupos = new Map<string, MetricaMonitorada[]>();
    for (const m of metricas) {
      const chave = `${m.regiao}:${m.janelaHoras}`;
      grupos.set(chave, [...(grupos.get(chave) ?? []), m]);
    }
    const series = new Map<string, PontoDeMetrica[]>();
    await Promise.all([...grupos.values()].map(async (grupo) => {
      const { regiao, janelaHoras } = grupo[0];
      const consultas: MetricDataQuery[] = grupo.map((m, i) => ({
        Id: `m${i}`,
        ReturnData: true,
        MetricStat: {
          Metric: {
            Namespace: m.namespace, MetricName: m.metrica,
            Dimensions: Object.entries(m.dimensoes).map(([Name, Value]) => ({ Name, Value })),
          },
          Period: m.periodo,
          Stat: m.estatistica,
        },
      }));
      const pontos = new Map<string, PontoDeMetrica[]>();
      let token: string | undefined;
      do {
        const resposta = await this.clientes[regiao].send(new GetMetricDataCommand({
          MetricDataQueries: consultas,
          StartTime: new Date(fim.getTime() - janelaHoras * 3_600_000),
          EndTime: fim,
          ScanBy: "TimestampAscending",
          NextToken: token,
        }), { abortSignal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
        for (const resultado of resposta.MetricDataResults ?? []) {
          const indice = Number(resultado.Id?.slice(1));
          const metrica = grupo[indice];
          if (!metrica) continue;
          const lista = pontos.get(metrica.chave) ?? [];
          (resultado.Timestamps ?? []).forEach((instante, j) => {
            const valor = resultado.Values?.[j];
            if (valor !== undefined) lista.push({ instante: instante.toISOString(), valor });
          });
          pontos.set(metrica.chave, lista);
        }
        token = resposta.NextToken;
      } while (token);
      for (const [chave, lista] of pontos) series.set(chave, lista.sort((a, b) => a.instante.localeCompare(b.instante)));
    }));
    return series;
  }

  destroy() {
    for (const cliente of new Set(Object.values(this.clientes))) cliente.destroy();
  }
}
