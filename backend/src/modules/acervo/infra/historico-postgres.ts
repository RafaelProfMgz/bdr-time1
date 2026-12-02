import type { PoolClient } from "pg";
import type { Consulta } from "../application/acervo.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { comIdInteiro } from "./inteiro-json";

const origem = `json_build_object('documento_id', r.documento_id, 'nome_arquivo', d.nome_arquivo,
  'aba', r.aba, 'linha', r.linha, 'coluna', null)`;
const juntarDocumento = "JOIN documento d ON d.id = r.documento_id AND d.empresa_id = r.empresa_id";
const fonteArmazem = "armazens_graneleiros";

export class HistoricoPostgres {
  constructor(private readonly client: PoolClient, private readonly empresa: string, private readonly precos: boolean) {}

  async armazens(id?: string, obra?: number) {
    const { rows } = await this.client.query<{ id: string; origem: { documento_id: number; aba: string; linha: number } }>(`
      SELECT r.id::text AS id, r.obra_id, o.nome AS obra_nome, r.obra_referencia, r.ano,
             r.parede, r.vao, r.comprimento, r.projeto, r.tipo, r.produto, r.area,
             r.capacidade, r.tipo_estaca, r.peso_aco_total, r.taxa_aco_m2, r.status, ${origem} AS origem
      FROM armazem_graneleiro r
      ${juntarDocumento}
      LEFT JOIN obra o ON o.id = r.obra_id AND o.empresa_id = r.empresa_id
      WHERE r.empresa_id = $1 AND ($2::bigint IS NULL OR r.id = $2) AND ($3::integer IS NULL OR r.obra_id = $3)
      ORDER BY r.ano DESC NULLS LAST, r.obra_referencia, r.id
    `, [this.empresa, id ?? null, obra ?? null]);
    return rows.map(comIdInteiro);
  }

  async armazem(id: string) {
    const [armazem] = await this.armazens(id);
    if (!armazem) throw new ErroAcesso(404, "Armazém não encontrado.");
    const { documento_id, aba, linha } = armazem.origem;
    const parametros = await this.client.query(`
      SELECT grupo, indicador, chave, valor, valor_texto, status, coluna
      FROM obra_indicador WHERE empresa_id = $1 AND documento_id = $2 AND aba = $3 AND linha = $4 AND fonte = $5
      ORDER BY coluna
    `, [this.empresa, documento_id, aba, linha, fonteArmazem]);
    return { ...armazem, parametros: parametros.rows };
  }

  async obra(id: number) {
    await this.verificarObra(id);
    const indicadores = (await this.client.query(`
      SELECT r.fonte, r.grupo, r.indicador, r.chave, r.valor, r.valor_texto, r.status,
             json_build_object('documento_id', r.documento_id, 'nome_arquivo', d.nome_arquivo,
               'aba', r.aba, 'linha', r.linha, 'coluna', r.coluna) AS origem
      FROM obra_indicador r ${juntarDocumento}
      WHERE r.empresa_id = $1 AND r.obra_id = $2 AND r.fonte <> $3
      ORDER BY r.fonte, r.linha, r.coluna
    `, [this.empresa, id, fonteArmazem])).rows;
    const custos = this.precos ? (await this.client.query(`
      SELECT r.ano, r.familia_codigo, r.familia, r.centro_custo_codigo, r.centro_custo_descricao,
             r.orcado, r.realizado, r.comprometido, r.status, ${origem} AS origem
      FROM custo_centro_obra r ${juntarDocumento} WHERE r.empresa_id = $1 AND r.obra_id = $2
      ORDER BY r.familia_codigo, r.centro_custo_codigo, r.linha
    `, [this.empresa, id])).rows : [];
    const armazens = await this.armazens(undefined, id);
    const contagens = (await this.client.query(`
      SELECT
        (SELECT count(*)::int FROM controle_proposta WHERE empresa_id = $1 AND obra_id = $2) AS propostas,
        (SELECT count(*)::int FROM obra_indicador WHERE empresa_id = $1 AND obra_id = $2 AND fonte <> $3) AS indicadores,
        (SELECT count(*)::int FROM custo_centro_obra WHERE empresa_id = $1 AND obra_id = $2) AS custos,
        (SELECT count(*)::int FROM armazem_graneleiro WHERE empresa_id = $1 AND obra_id = $2) AS armazens,
        (SELECT count(*)::int FROM quantitativo_servico WHERE empresa_id = $1 AND obra_id = $2) AS quantitativos,
        count(*) FILTER (WHERE fonte = 'orcamento')::int AS orcamento,
        count(*) FILTER (WHERE fonte = 'mc_total')::int AS mc_total,
        count(*) FILTER (WHERE fonte = 'custo_sienge')::int AS custo_sienge
      FROM orcamento_planilha_item WHERE empresa_id = $1 AND obra_id = $2
    `, [this.empresa, id, fonteArmazem])).rows[0];
    return { obra_id: id, indicadores, custos, armazens, contagens, pode_ver_precos: this.precos };
  }

  async propostas(id: number) {
    await this.verificarObra(id);
    const { rows } = await this.client.query<{ id: string }>(`
      SELECT r.id::text AS id, r.ano, r.numero, r.codificacao, r.cliente, r.descricao,
             r.municipio, r.uf, r.solicitacao::text, r.entrega::text, r.data_fechamento::text,
             r.status_orcamento, r.revisao, r.categoria, r.segmento, r.tipo, r.prazo_contratado,
             r.orcamentista, r.area_m2, r.aco_civil_kg, r.aco_ca_kg, r.concreto_m3, r.pre_moldado_m3,
             r.isopainel_m2, CASE WHEN $3 THEN r.venda END AS venda,
             CASE WHEN $3 THEN r.custo_direto END AS custo_direto, r.observacao, r.status, ${origem} AS origem
      FROM controle_proposta r ${juntarDocumento} WHERE r.empresa_id = $1 AND r.obra_id = $2
      ORDER BY r.ano DESC NULLS LAST, r.numero DESC NULLS LAST, r.id
    `, [this.empresa, id, this.precos]);
    return rows.map(comIdInteiro);
  }

  async pagina(consulta: Extract<Consulta, { tipo: "quantitativos" | "planilha" }>) {
    await this.verificarObra(consulta.id);
    const fonte = consulta.tipo === "planilha" ? consulta.fonte ?? "orcamento" : null;
    const busca = consulta.busca?.trim() || null;
    const termo = busca?.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
    const tabela = fonte ? "orcamento_planilha_item" : "quantitativo_servico";
    const filtro = `r.empresa_id = $1 AND r.obra_id = $2
      AND ($3::text IS NULL OR r.descricao_normalizada LIKE $3 OR r.codigo_gc = $4 ${fonte ? "OR r.item = $4" : ""})
      ${fonte ? "AND r.fonte = $5" : "AND $5::text IS NULL"}`;
    const valores = [this.empresa, consulta.id, termo ? `%${termo}%` : null, busca, fonte];
    const total = (await this.client.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM ${tabela} r WHERE ${filtro}`, valores,
    )).rows[0].total;
    const comuns = "r.id::text AS id, r.nivel, r.item, r.codigo_gc, r.descricao, r.unidade, r.status";
    const colunas = fonte
      ? "r.quantidade, r.memorial_parametro, r.memorial_unidade, r.memorial_valor, r.memorial_texto"
      : "r.unidade_construtiva, r.etapa, r.subetapa, r.quantidade_orcada, r.quantidade_projeto, r.tipo_desvio";
    const camposPreco = fonte
      ? ["custo_unitario", "custo_total", "material", "mao_de_obra", "equipamento", "verbas",
        "eletromecanica", "venda_unitaria", "venda_total"]
      : ["preco_unitario_orcado", "valor_orcado", "valor_projeto"];
    const valoresVisiveis = camposPreco.map((campo) => `CASE WHEN $8 THEN r.${campo} END AS ${campo}`).join(", ");
    const itens = (await this.client.query<{ id: string }>(`
      SELECT ${comuns}, ${colunas}, ${valoresVisiveis}, ${origem} AS origem
      FROM ${tabela} r ${juntarDocumento} WHERE ${filtro}
      ORDER BY r.documento_id, r.linha LIMIT $6 OFFSET $7
    `, [...valores, consulta.limite, consulta.deslocamento, this.precos])).rows.map(comIdInteiro);
    return { ...(fonte && { fonte }), total, itens, pode_ver_precos: this.precos };
  }

  private async verificarObra(id: number) {
    const existe = await this.client.query("SELECT 1 FROM obra WHERE empresa_id = $1 AND id = $2", [this.empresa, id]);
    if (!existe.rowCount) throw new ErroAcesso(404, "Obra não encontrada.");
  }
}
