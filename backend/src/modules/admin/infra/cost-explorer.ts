import {
  CostExplorerClient, GetCostAndUsageCommand, GetCostForecastCommand, type Expression,
} from "@aws-sdk/client-cost-explorer";
import type { CustoDiario, FiltroDeCusto } from "../domain/admin";
import type { FonteDeCustos } from "../application/portas";

const TEMPO_LIMITE_MS = 15_000;

/**
 * Só o uso (RECORD_TYPE = Usage): créditos, assinaturas e impostos ficam de fora, porque com os créditos do evento o
 * custo líquido fica perto de zero. Mais serviço, região e, se houver, a tag de alocação de custo.
 */
export function expressaoDoFiltro(f: FiltroDeCusto): Expression {
  const partes: Expression[] = [
    { Dimensions: { Key: "SERVICE", Values: [...f.servicos] } },
    { Dimensions: { Key: "RECORD_TYPE", Values: ["Usage"] } },
  ];
  if (f.regioes.length) partes.push({ Dimensions: { Key: "REGION", Values: [...f.regioes] } });
  if (f.tag) partes.push({ Tags: { Key: f.tag.chave, Values: [f.tag.valor], MatchOptions: ["EQUALS"] } });
  return { And: partes };
}

/** Custo diário por serviço e previsão, filtrados pelos serviços do Traço. O cliente deve apontar para us-east-1. */
export class CostExplorerCustos implements FonteDeCustos {
  constructor(private readonly cliente: CostExplorerClient) {}

  async diario(inicio: string, fim: string, filtro: FiltroDeCusto) {
    const linhas: CustoDiario[] = [];
    let token: string | undefined;
    do {
      const resposta = await this.cliente.send(new GetCostAndUsageCommand({
        TimePeriod: { Start: inicio, End: fim },
        Granularity: "DAILY",
        Metrics: ["UnblendedCost"],
        GroupBy: [{ Type: "DIMENSION", Key: "SERVICE" }],
        Filter: expressaoDoFiltro(filtro),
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

  async previsao(inicio: string, fim: string, filtro: FiltroDeCusto) {
    const resposta = await this.cliente.send(new GetCostForecastCommand({
      TimePeriod: { Start: inicio, End: fim },
      Metric: "UNBLENDED_COST",
      Granularity: "MONTHLY",
      Filter: expressaoDoFiltro(filtro),
    }), { abortSignal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
    return resposta.Total?.Amount ?? null;
  }

  destroy() {
    this.cliente.destroy();
  }
}
