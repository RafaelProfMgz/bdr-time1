import { CAMPOS_MEDIDOS } from "./indices";

export type Documento = Record<string, unknown>;
type Linha = Record<string, unknown>;

const DECIMAL = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const TEXTO_MAX = 2000;
export const STATUS_BRUTO = "bruto";

const decimal = (valor: unknown) => (valor === null || valor === undefined ? null : Number(valor));

/** Mesma regra de `numero_do_campo` do legado: vírgula decimal, só valor finito e positivo. */
export function numeroDoCampo(valor: string | null | undefined): number | null {
  if (valor === null || valor === undefined) return null;
  const texto = valor.includes(",") ? valor.trim().replaceAll(".", "").replace(",", ".") : valor.trim();
  if (!DECIMAL.test(texto)) return null;
  const numero = Number(texto);
  return Number.isFinite(numero) && numero > 0 ? numero : null;
}

export function documentoItem(r: Linha): Documento {
  return {
    id: String(r.id), empresa_id: String(r.empresa_id), obra_id: r.obra_id,
    descricao: r.descricao, descricao_normalizada: r.descricao_normalizada ?? null, unidade: r.unidade ?? null,
    quantidade: decimal(r.quantidade),
    insumo_id: r.insumo_id === null || r.insumo_id === undefined ? null : String(r.insumo_id),
    insumo_codigo: r.insumo_codigo ?? null, insumo_nome: r.insumo_nome ?? null,
  };
}

/** `medidas`: campo → valor extraído e revisado da obra. O que não foi revisado fica fora (nunca estimado). */
export function documentoObra(r: Linha, medidas: Record<string, number | null> = {}): Documento {
  const doc: Documento = {
    id: r.id, empresa_id: String(r.empresa_id), nome: r.nome, codigo: r.codigo ?? null, tipologia: r.tipologia,
    cidade: r.cidade ?? null, uf: r.uf ?? null, ano: r.ano ?? null, status: r.status, area: decimal(r.area_m2),
  };
  for (const campo of CAMPOS_MEDIDOS) if (campo in medidas) doc[campo] = medidas[campo];
  return doc;
}

export function documentoOrcamento(r: Linha, itens: string[] = [], obras: string[] = []): Documento {
  const criado = r.criado_em instanceof Date ? r.criado_em.getTime() : Date.parse(String(r.criado_em));
  return {
    id: String(r.id), empresa_id: String(r.empresa_id), codigo: r.codigo, titulo: r.titulo, status: r.status,
    pedido_texto: r.pedido_texto ?? null, criado_em: Math.trunc(criado / 1000), itens, obras,
  };
}

export function documentoTexto(r: Linha): Documento {
  return {
    id: String(r.id), empresa_id: String(r.empresa_id), obra_id: r.obra_id, documento_id: r.documento_id,
    texto: r.texto, nome_arquivo: r.nome_arquivo,
  };
}

function juntar(...partes: unknown[]): string {
  const vistos: string[] = [];
  for (const p of partes) {
    if (p === null || p === undefined) continue;
    const t = String(p).trim();
    if (t && !vistos.includes(t)) vistos.push(t);
  }
  return [...vistos.join(" · ")].slice(0, TEXTO_MAX).join("");
}

type Montador = (r: Linha) => string | null;
interface TabelaHistorico { titulo: Montador; texto: Montador; codigo: Montador; obra: boolean }

const texto = (campo: string): Montador => (r) => (r[campo] as string | null) ?? null;
const celulas = (r: Linha) => (Array.isArray(r.valores) ? r.valores : []).filter((v): v is string => typeof v === "string");

/** Só campos de texto: nada de dinheiro entra no índice. `obra`: a tabela tem `obra_id`. */
export const TABELAS_HISTORICO: Record<string, TabelaHistorico> = {
  controle_proposta: {
    titulo: (r) => juntar(r.codificacao, r.descricao) || null,
    texto: (r) => juntar(r.cliente, r.municipio, r.uf, r.categoria, r.segmento, r.tipo, r.status_orcamento,
      r.orcamentista, r.obra_nome, r.observacao),
    codigo: texto("obra_codigo"), obra: true,
  },
  custo_centro_obra: {
    titulo: (r) => juntar(r.centro_custo_descricao, r.obra_referencia),
    texto: (r) => juntar(r.familia, r.classe_custo, r.tipo_obra, r.caracteristica),
    codigo: texto("centro_custo_codigo"), obra: true,
  },
  centro_custo: {
    titulo: (r) => juntar(r.nome), texto: (r) => juntar(r.familia_nome), codigo: texto("codigo"), obra: false,
  },
  centro_custo_descricao: {
    titulo: texto("descricao"), texto: (r) => juntar(r.especificacao), codigo: texto("centro_custo_codigo"), obra: false,
  },
  quantitativo_servico: {
    titulo: texto("descricao"),
    texto: (r) => juntar(r.unidade_construtiva, r.etapa, r.subetapa, r.projeto, r.unidade, r.tipo_desvio),
    codigo: texto("codigo_gc"), obra: true,
  },
  custo_insumo_referencia: {
    titulo: texto("descricao"), texto: (r) => juntar(r.categoria, r.unidade, r.tipo, r.referencia),
    codigo: texto("centro_custo_codigo"), obra: false,
  },
  obra_indicador: {
    titulo: (r) => juntar(r.indicador, r.obra_referencia), texto: (r) => juntar(r.grupo, r.fonte, r.valor_texto),
    codigo: () => null, obra: true,
  },
  armazem_graneleiro: {
    titulo: (r) => juntar("Armazém", r.obra_referencia),
    texto: (r) => juntar(r.tipo, r.produto, r.tipo_estaca, r.projeto, r.parede), codigo: () => null, obra: true,
  },
  orcamento_planilha_item: {
    titulo: texto("descricao"), texto: (r) => juntar(r.unidade, r.memorial_parametro, r.memorial_texto, r.fonte),
    codigo: (r) => juntar(r.item, r.codigo_gc) || null, obra: true,
  },
  planilha_linha: {
    titulo: (r) => juntar(...celulas(r).slice(0, 3)) || null,
    // Só células de texto: números (quantidades, preços) ficam fora do índice.
    texto: (r) => juntar(...celulas(r)), codigo: () => null, obra: true,
  },
};

export function documentoHistorico(tabela: string, r: Linha): Documento {
  const t = TABELAS_HISTORICO[tabela];
  if (!t) throw new Error(`tabela de histórico desconhecida: ${tabela}`);
  return {
    id: `${tabela}-${r.id}`, tipo: tabela, registro_id: Number(r.id), empresa_id: String(r.empresa_id),
    obra_id: t.obra ? r.obra_id ?? null : null, status: "status" in r ? r.status : STATUS_BRUTO,
    documento_id: r.documento_id, arquivo: r.arquivo, aba: r.aba, linha: r.linha,
    titulo: t.titulo(r) || r.aba, texto: t.texto(r) || "", codigo: t.codigo(r),
  };
}
