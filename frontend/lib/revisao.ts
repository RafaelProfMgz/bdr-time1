import { chamarApi } from "@/lib/api";
import type { StatusRevisao } from "@/lib/historico";

export type Alerta = "unidade_desconhecida" | "valor_fora_da_faixa" | "descricao_vazia";

export const ROTULO_ALERTA: Record<Alerta, string> = {
  unidade_desconhecida: "Unidade desconhecida",
  valor_fora_da_faixa: "Valor fora da faixa",
  descricao_vazia: "Descrição vazia",
};

export type ResumoAba = {
  documento_id: number;
  nome_arquivo: string;
  aba: string;
  total: number;
  pendentes: number;
  aprovados: number;
  corrigidos: number;
  rejeitados: number;
  com_alerta: number;
};

export type PaginaAbas = { total: number; itens: ResumoAba[] };

export type LinhaDaAba = {
  tabela: "preco" | "item";
  id: number;
  linha: number;
  descricao: string;
  unidade: string | null;
  valor: string | null;
  quantidade: string | null;
  total: string | null;
  status: StatusRevisao;
  alertas: Alerta[];
};

export type DetalheDaAba = { resumo: ResumoAba; linhas_com_alerta: LinhaDaAba[]; amostra: LinhaDaAba[] };

export type AprovacaoDaAba = { documento_id: number; aba: string; aprovadas: number; ignoradas_com_alerta: number };

export const caminhoDaAba = (documento: number, aba: string) =>
  `/revisao/documentos/${documento}/abas/${encodeURIComponent(aba)}`;

export const enderecoDaAba = (documento: number, aba: string) =>
  `/revisao/aba?${new URLSearchParams({ documento: String(documento), aba })}`;

export function aprovarAba(
  empresa: string,
  documento: number,
  aba: string,
  incluirAlertas: boolean,
  justificativa: string | null,
) {
  return chamarApi<AprovacaoDaAba>(empresa, `${caminhoDaAba(documento, aba)}/aprovacao`, "POST", {
    incluir_alertas: incluirAlertas,
    justificativa: incluirAlertas ? justificativa : null,
  });
}

/** Quantas linhas a aprovação em lote vai aprovar. */
export function linhasAAprovar(resumo: ResumoAba, incluirAlertas: boolean) {
  return incluirAlertas ? resumo.pendentes : resumo.pendentes - resumo.com_alerta;
}
