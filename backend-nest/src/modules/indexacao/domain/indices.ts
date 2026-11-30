export type Indice = "itens" | "textos" | "obras" | "orcamentos" | "historico";
export const INDICES: readonly Indice[] = ["itens", "textos", "obras", "orcamentos", "historico"];

export const SUFIXOS: Record<Indice, string> = {
  itens: "", textos: "_textos", obras: "_obras", orcamentos: "_orcamentos", historico: "_historico",
};

export const LIMITE_PAGINACAO = 1000;
export const CAMPOS_BUSCA_ITEM = ["descricao", "descricao_normalizada", "unidade"];
export const CAMPOS_MEDIDOS = ["comprimento", "largura", "altura", "capacidade"] as const;
export const CAMPOS_FAIXA = ["area", "capacidade", "comprimento", "largura", "altura"];
export const STATUS_CONSULTAVEIS = ["aprovado", "corrigido"];

export type ConfigIndice = Record<string, unknown>;

/** Idênticas às do indexador legado (`backend/app/indexador_busca.py` e `indexar_historico.py`). */
export const CONFIG_INDICES: Record<Indice, ConfigIndice> = {
  itens: {
    searchableAttributes: [...CAMPOS_BUSCA_ITEM, "insumo_codigo", "insumo_nome"],
    filterableAttributes: ["empresa_id", "obra_id", "insumo_id", "quantidade"],
    displayedAttributes: ["id"],
    pagination: { maxTotalHits: LIMITE_PAGINACAO },
  },
  textos: {
    searchableAttributes: ["texto", "nome_arquivo"],
    filterableAttributes: ["empresa_id", "obra_id", "documento_id"],
    displayedAttributes: ["id", "texto"],
    localizedAttributes: [{ attributePatterns: ["texto", "nome_arquivo"], locales: ["por"] }],
    pagination: { maxTotalHits: LIMITE_PAGINACAO },
  },
  obras: {
    searchableAttributes: ["nome", "codigo", "tipologia", "cidade"],
    filterableAttributes: ["empresa_id", "tipologia", "uf", "status", ...CAMPOS_FAIXA],
    displayedAttributes: ["id"],
    localizedAttributes: [{ attributePatterns: ["*"], locales: ["por"] }],
    pagination: { maxTotalHits: LIMITE_PAGINACAO },
  },
  orcamentos: {
    searchableAttributes: ["codigo", "titulo", "pedido_texto", "itens", "obras"],
    filterableAttributes: ["empresa_id", "status"],
    sortableAttributes: ["criado_em"],
    displayedAttributes: ["id"],
    localizedAttributes: [{ attributePatterns: ["*"], locales: ["por"] }],
    pagination: { maxTotalHits: LIMITE_PAGINACAO },
  },
  historico: {
    searchableAttributes: ["titulo", "texto", "codigo"],
    filterableAttributes: ["empresa_id", "tipo", "status", "obra_id", "documento_id", "aba"],
    displayedAttributes: [
      "id", "tipo", "registro_id", "titulo", "codigo", "obra_id", "status", "documento_id", "arquivo", "aba", "linha",
    ],
    localizedAttributes: [{ attributePatterns: ["*"], locales: ["por"] }],
    pagination: { maxTotalHits: 1000 },
  },
};

export const TAMANHO_LOTE = 200;
export const DOCUMENTOS_POR_LOTE = 20;
export const ITENS_POR_ORCAMENTO = 300;
export const LOTE_HISTORICO = 1000;
