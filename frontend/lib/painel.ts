export type CampoDoPainel =
  | "cidade"
  | "uf"
  | "ano"
  | "area_m2"
  | "comprimento"
  | "largura"
  | "altura"
  | "capacidade"
  | "fundacao";

export type CoberturaDeCampo = { campo: CampoDoPainel; obras: number; percentual: string | null };

export type MetricaDeBaseline = {
  chave: "tempo_pesquisa" | "arquivos_abertos" | "etapas";
  nome: string;
  unidade: string;
  antes: string | null;
  depois: string | null;
};

export type Painel = {
  obras: number;
  cobertura_campos: CoberturaDeCampo[];
  unidades: { total: number; conhecidas: number; percentual: string | null };
  fonte: { total: number; com_fonte: number; percentual: string | null };
  revisao: { total: number; revisados: number; pendentes: number; rejeitados: number; percentual: string | null };
  baseline: { medido_em: string | null; metricas: MetricaDeBaseline[] };
};

export const ROTULO_CAMPO: Record<CampoDoPainel, string> = {
  cidade: "Cidade",
  uf: "UF",
  ano: "Ano",
  area_m2: "Área",
  comprimento: "Comprimento",
  largura: "Largura",
  altura: "Altura",
  capacidade: "Capacidade",
  fundacao: "Fundação",
};
