export interface ObraDoAcervo {
  id: number;
  nome: string;
  tipologia: string | null;
  cidade: string | null;
  uf: string | null;
  ano: number | null;
  area_m2: string | null;
  comprimento: string | null;
  largura: string | null;
  altura: string | null;
  capacidade: string | null;
  fundacao: string | null;
  arquivo: string | null;
}

export interface ItemDaObra {
  descricao: string;
  unidade: string | null;
  quantidade: string | null;
  nome_arquivo: string;
}

export interface ObraDetalhada {
  obra: ObraDoAcervo;
  /** Itens revisados, sem custo. Vazio sem `projeto:ver`. */
  itens: ItemDaObra[];
}

export interface FiltroPrecoDeReferencia {
  busca: string;
  unidade?: string;
  fornecedor?: string;
  limite: number;
}

export interface PrecoDeReferencia {
  descricao: string;
  unidade: string | null;
  preco_unitario: string | null;
  fonte: "planilha" | "fornecedor";
  fornecedor: string | null;
  vigente_desde: string | null;
  origem: string | null;
}

export interface PrecosDeReferencia {
  precos: PrecoDeReferencia[];
  /** Há mais resultados além do limite pedido. */
  truncado: boolean;
}
