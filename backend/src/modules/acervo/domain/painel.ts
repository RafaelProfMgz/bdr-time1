export interface MetricaDeBaseline {
  chave: string;
  nome: string;
  unidade: string;
  antes: string | null;
  depois: string | null;
}

export interface Baseline {
  medido_em: string | null;
  metricas: MetricaDeBaseline[];
}

/** Cópia de `docs/metricas/baseline.json`, que não entra na imagem da API. */
export const BASELINE: Baseline = {
  medido_em: null,
  metricas: [
    { chave: "tempo_pesquisa", nome: "Tempo de pesquisa", unidade: "min", antes: null, depois: null },
    { chave: "arquivos_abertos", nome: "Arquivos abertos", unidade: "arquivos", antes: null, depois: null },
    { chave: "etapas", nome: "Número de etapas", unidade: "etapas", antes: null, depois: null },
  ],
};

/** Campos da ficha da obra: os da tabela `obra` e os extraídos dos documentos (só revisados contam). */
export const CAMPOS_DA_OBRA = ["cidade", "uf", "ano", "area_m2"] as const;
export const CAMPOS_EXTRAIDOS = ["comprimento", "largura", "altura", "capacidade", "fundacao"] as const;

/** Percentual com uma casa, como texto; `null` quando não há base para medir. */
export function percentual(parte: number, total: number): string | null {
  if (total <= 0) return null;
  return (Math.round((parte * 1000) / total) / 10).toFixed(1);
}
