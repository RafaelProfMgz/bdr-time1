import type { CustoDiario, FiltroDeCusto, MetricaMonitorada, StatusDoComponente } from "../domain/admin";

/** Cost Explorer. Cada chamada custa US$ 0,01: o serviço guarda o resultado em cache. */
export interface FonteDeCustos {
  /** Custo diário por serviço entre `inicio` (inclusive) e `fim` (exclusive), datas AAAA-MM-DD. */
  diario(inicio: string, fim: string, filtro: FiltroDeCusto): Promise<CustoDiario[]>;
  /** Previsão do custo de `inicio` até `fim`; `null` quando a AWS não tem histórico para prever. */
  previsao(inicio: string, fim: string, filtro: FiltroDeCusto): Promise<string | null>;
}

export interface PontoDeMetrica {
  instante: string;
  valor: number;
}

/** CloudWatch GetMetricData. A série volta em ordem cronológica; sem dado, vazia. */
export interface FonteDeMetricas {
  consultar(metricas: MetricaMonitorada[], fim: Date): Promise<Map<string, PontoDeMetrica[]>>;
}

export interface Componente {
  chave: string;
  nome: string;
  status: StatusDoComponente;
  latencia_ms: number | null;
  detalhe: string | null;
}

export interface EstadoDaFila {
  pendentes: number | null;
  em_processamento: number | null;
  atrasadas: number | null;
  falhas_dlq: number | null;
}

/** Sondas das dependências (banco, busca, serviços Python) e o estado da fila SQS agora. */
export interface SondaDeSaude {
  componentes(): Promise<Componente[]>;
  fila(): Promise<EstadoDaFila | null>;
}
