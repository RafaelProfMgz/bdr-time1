import {
  CostExplorerClient, GetCostAndUsageCommand, GetCostForecastCommand, type Expression,
} from "@aws-sdk/client-cost-explorer";
import type { CustoDiario } from "../domain/admin";
import type { FonteDeCustos } from "../application/portas";

const TEMPO_LIMITE_MS = 15_000;

/**
 * Só o uso (RECORD_TYPE = Usage), dos serviços do Traço. Créditos, assinaturas e impostos ficam de fora: com os
 * créditos do evento o custo líquido da conta fica perto de zero e esconderia o consumo real.
 */
const filtro = (servicos: readonly string[]): Expression => ({
  And: [
    { Dimensions: { Key: "SERVICE", Values: [...servicos] } },
    { Dimensions: { Key: "RECORD_TYPE", Values: ["Usage"] } },
  ],
});

/** Custo diário por serviço e previsão, filtrados pelos serviços do Traço. O cliente deve apontar para us-east-1. */
export class CostExplorerCustos implements FonteDeCustos {
  constructor(private readonly cliente: CostExplorerClient) {}

  async diario(inicio: string, fim: string, servicos: readonly string[]) {
    const linhas: CustoDiario[] = [];
    let token: string | undefined;
    do {
      const resposta = await this.cliente.send(new GetCostAndUsageCommand({
        TimePeriod: { Start: inicio, End: fim },
        Granularity: "DAILY",
        Metrics: ["UnblendedCost"],
        GroupBy: [{ Type: "DIMENSION", Key: "SERVICE" }],
        Filter: filtro(servicos),
        NextPageToken: token,
      }), { abortSignal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
      for (const periodo of resposta.ResultsByTime ?? []) {
        const data = periodo.TimePeriod?.Start;
        if (!data) continue;
        for (const grupo of periodo.Groups ?? []) {
          const custo = grupo.Metrics?.UnblendedCost;
          const servico = grupo.Keys?.[0];
          if (!servico || custo?.Amount === undefined) continue;
          linhas.push({ data, servico, valor: custo.Amount, moeda: custo.Unit ?? "USD", estimado: Boolean(periodo.Estimated) });
        }
      }
      token = resposta.NextPageToken;
    } while (token);
    return linhas;
  }

  async previsao(inicio: string, fim: string, servicos: readonly string[]) {
    const resposta = await this.cliente.send(new GetCostForecastCommand({
      TimePeriod: { Start: inicio, End: fim },
      Metric: "UNBLENDED_COST",
      Granularity: "MONTHLY",
      Filter: filtro(servicos),
    }), { abortSignal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
    return resposta.Total?.Amount ?? null;
  }

  destroy() {
    this.cliente.destroy();
  }
}
