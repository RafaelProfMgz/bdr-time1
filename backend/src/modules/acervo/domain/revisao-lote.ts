export const ALERTAS = ["unidade_desconhecida", "valor_fora_da_faixa", "descricao_vazia"] as const;
export type Alerta = (typeof ALERTAS)[number];

export const TAMANHO_AMOSTRA = 20;
export const LIMITE_LINHAS_COM_ALERTA = 200;

export const UNIDADES_CONHECIDAS: readonly string[] = [
  "m", "m2", "m²", "m3", "m³", "cm", "mm", "km", "ha",
  "kg", "g", "t", "ton", "l", "ml",
  "un", "und", "unid", "pç", "pc", "pç.", "cj", "par", "jg", "rl", "sc", "cx", "gl", "br", "bd", "lt", "kit",
  "h", "hh", "dia", "dias", "mês", "mes", "meses", "sem", "ano",
  "vb", "verba", "%", "kw", "kwh", "kva", "mpa", "kgf", "tf",
  "m/mês", "m²/mês", "un/mês", "t.km", "m3.km", "m³.km", "tkm",
];

export const FAIXAS = {
  valorUnitarioMaximo: 10_000_000,
  quantidadeMaxima: 1_000_000_000,
  totalMaximo: 100_000_000_000,
} as const;

export interface PedidoAprovacao {
  incluirAlertas: boolean;
  justificativa?: string | null;
}

export function validarAprovacao({ incluirAlertas, justificativa }: PedidoAprovacao): string | null {
  if (incluirAlertas && !justificativa) return "Informe a justificativa para aprovar também as linhas com alerta.";
  return null;
}
