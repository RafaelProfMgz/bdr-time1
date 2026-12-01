import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import type { FiltroPrecos, PrecosRepositorio, PrecosTransacao, SessaoEmpresa } from "../application/precos.service";
import { CAMPOS_CORRIGIVEIS, normalizarTexto, type PlanoRevisao, type PrecoAtual } from "../domain/preco";
import type { FiltroPrecoDeReferencia, PrecoDeReferencia, PrecosDeReferencia } from "../domain/publico";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import { celulasDaLinha, lerValores } from "./celula-planilha";
import { inteiroJson } from "./inteiro-json";
import { instanteIso, naEmpresa } from "./transacao-empresa";

const escaparLike = (texto: string) => texto.replace(/[\\%_]/g, "\\$&");

const origemDe = (r: { documento_id: string | null; nome_arquivo: string; aba: string; linha: number }) =>
  r.documento_id === null ? null
    : { documento_id: inteiroJson(r.documento_id), nome_arquivo: r.nome_arquivo, aba: r.aba, linha: r.linha, coluna: null };

const importacaoDe = (r: { lote_id: string | null; lote_arquivo: string | null; aba: string; linha: number }) =>
  !r.lote_id ? null : { lote_id: r.lote_id, nome_arquivo: r.lote_arquivo, aba: r.aba || null, linha: r.linha };

@Injectable()
export class PrecosPostgres implements PrecosRepositorio {
  constructor(private readonly acesso: AcessoPostgres, private readonly empresas: EmpresaService) {}

  transacao<T>(ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: PrecosTransacao, sessao: SessaoEmpresa) => Promise<T>) {
    return naEmpresa(this.acesso, this.empresas, ator, empresa, permissao, (client, vinculo) =>
      executar(new PrecosTx(client, vinculo.id), { usuarioId: ator.usuario.id, permissoes: vinculo.permissoes }));
  }
}

export class PrecosTx implements PrecosTransacao {
  constructor(private readonly client: PoolClient, private readonly empresa: string) {}

  async listar({ busca, categoria, limite, deslocamento }: FiltroPrecos) {
    const termo = busca?.trim() ? busca.trim() : null;
    const filtro = [
      this.empresa,
      termo === null ? null : `%${normalizarTexto(busca ?? "")}%`,
      termo === null ? null : `%${termo.toLowerCase()}%`,
      termo,
      categoria || null,
    ];
    const todos = `
      SELECT c.id, 'planilha'::text AS fonte, c.categoria, c.centro_custo_codigo, c.descricao,
             c.descricao_normalizada AS normalizada, c.unidade, c.preco_unitario, c.quantidade,
             NULL::text AS fornecedor, NULL::date AS vigente_desde, c.status::text AS status,
             c.documento_id, d.nome_arquivo, c.aba, c.linha, c.importacao_lote_id AS lote_id, l.nome_arquivo AS lote_arquivo
      FROM custo_insumo_referencia c
      LEFT JOIN documento d ON d.id = c.documento_id AND d.empresa_id = c.empresa_id
      LEFT JOIN importacao_lote l ON l.id = c.importacao_lote_id AND l.empresa_id = c.empresa_id
      WHERE c.empresa_id = $1
      UNION ALL
      SELECT NULL::bigint, 'fornecedor'::text, i.categoria, NULL::text, i.descricao,
             lower(i.descricao), i.unidade, pf.preco, NULL::numeric,
             f.razao_social, pf.vigente_desde, NULL::text,
             NULL::bigint, NULL::text, NULL::text, NULL::integer, NULL::uuid, NULL::text
      FROM insumo_fornecedor pf
      JOIN insumo i ON i.id = pf.insumo_id AND i.empresa_id = pf.empresa_id
      JOIN fornecedor f ON f.id = pf.fornecedor_id AND f.empresa_id = pf.empresa_id
      WHERE pf.empresa_id = $1`;
    const onde = `WHERE ($2::text IS NULL OR (t.normalizada LIKE $2 OR lower(t.descricao) LIKE $3 OR t.centro_custo_codigo = $4))
      AND ($5::text IS NULL OR t.categoria = $5)`;
    const { rows: [{ total }] } = await this.client.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM (${todos}) t ${onde}`, filtro);
    const { rows } = await this.client.query<{
      id: string | null; documento_id: string | null; nome_arquivo: string; aba: string; linha: number;
      lote_id: string | null; lote_arquivo: string | null;
    }>(`
      SELECT t.id::text AS id, t.fonte, t.categoria, t.centro_custo_codigo, t.descricao, t.unidade,
             t.preco_unitario, t.quantidade, t.fornecedor, t.vigente_desde::text AS vigente_desde, t.status,
             t.documento_id::text AS documento_id, t.nome_arquivo, t.aba, t.linha, t.lote_id::text AS lote_id, t.lote_arquivo
      FROM (${todos}) t ${onde}
      ORDER BY t.descricao, t.fonte, t.vigente_desde DESC NULLS LAST, t.id NULLS LAST, t.fornecedor,
               t.documento_id, t.aba, t.linha
      LIMIT $6 OFFSET $7
    `, [...filtro, limite, deslocamento]);
    return {
      total,
      itens: rows.map(({ documento_id, nome_arquivo, aba, linha, id, lote_id, lote_arquivo, ...preco }) => ({
        id: id === null ? null : inteiroJson(id), ...preco,
        origem: origemDe({ documento_id, nome_arquivo, aba, linha }),
        importacao: importacaoDe({ lote_id, lote_arquivo, aba, linha }),
      })),
    };
  }

  async consultarReferencias({ busca, unidade, fornecedor, limite }: FiltroPrecoDeReferencia): Promise<PrecosDeReferencia> {
    const originais = busca.trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
    const normalizadas = originais.map((palavra) => `%${escaparLike(normalizarTexto(palavra))}%`);
    const minusculas = originais.map((palavra) => `%${escaparLike(palavra)}%`);
    const { rows } = await this.client.query<PrecoDeReferencia>(`
      SELECT t.descricao, t.unidade, t.preco_unitario::text AS preco_unitario, t.fonte, t.fornecedor,
             t.vigente_desde::text AS vigente_desde, t.origem
      FROM (
        SELECT c.descricao, c.descricao_normalizada AS normalizada, c.unidade, c.preco_unitario, 'planilha'::text AS fonte,
               NULL::text AS fornecedor, NULL::date AS vigente_desde, coalesce(d.nome_arquivo, l.nome_arquivo) AS origem
        FROM custo_insumo_referencia c
        LEFT JOIN documento d ON d.id = c.documento_id AND d.empresa_id = c.empresa_id
        LEFT JOIN importacao_lote l ON l.id = c.importacao_lote_id AND l.empresa_id = c.empresa_id
        WHERE c.empresa_id = $1 AND c.status IN ('aprovado', 'corrigido')
        UNION ALL
        SELECT i.descricao, lower(i.descricao), i.unidade, pf.preco, 'fornecedor'::text,
               f.razao_social, pf.vigente_desde, NULL::text
        FROM insumo_fornecedor pf
        JOIN insumo i ON i.id = pf.insumo_id AND i.empresa_id = pf.empresa_id
        JOIN fornecedor f ON f.id = pf.fornecedor_id AND f.empresa_id = pf.empresa_id
        WHERE pf.empresa_id = $1
      ) t
      WHERE NOT EXISTS (
          SELECT 1 FROM unnest($2::text[], $3::text[]) AS p(normalizada, minuscula)
          WHERE t.normalizada NOT LIKE p.normalizada AND lower(t.descricao) NOT LIKE p.minuscula)
        AND ($4::text IS NULL OR lower(t.unidade) = lower($4))
        AND ($5::text IS NULL OR (t.fonte = 'fornecedor' AND lower(t.fornecedor) LIKE $5))
      ORDER BY t.descricao, t.fonte, t.vigente_desde DESC NULLS LAST, t.fornecedor, t.origem
      LIMIT $6
    `, [this.empresa, normalizadas, minusculas, unidade?.trim() || null,
      fornecedor?.trim() ? `%${escaparLike(fornecedor.trim().toLowerCase())}%` : null, limite + 1]);
    return { precos: rows.slice(0, limite), truncado: rows.length > limite };
  }

  async detalhar(id: string) {
    const { rows: [preco] } = await this.client.query<{
      id: string; documento_id: string | null; nome_arquivo: string; aba: string; linha: number;
      revisado_por: string | null; revisado_em: string | null; lote_id: string | null; lote_arquivo: string | null;
    }>(`
      SELECT c.id::text AS id, 'planilha'::text AS fonte, c.categoria, c.centro_custo_codigo, c.descricao, c.unidade,
             c.preco_unitario, c.quantidade, NULL::text AS fornecedor, NULL::text AS vigente_desde, c.status,
             c.documento_id::text AS documento_id, d.nome_arquivo, c.aba, c.linha,
             coalesce(nullif(u.nome, ''), u.email) AS revisado_por, ${instanteIso("c.revisado_em")} AS revisado_em,
             c.importacao_lote_id::text AS lote_id, l.nome_arquivo AS lote_arquivo
      FROM custo_insumo_referencia c
      LEFT JOIN documento d ON d.id = c.documento_id AND d.empresa_id = c.empresa_id
      LEFT JOIN importacao_lote l ON l.id = c.importacao_lote_id AND l.empresa_id = c.empresa_id
      LEFT JOIN usuario u ON u.id = c.revisado_por
      WHERE c.empresa_id = $1 AND c.id = $2
    `, [this.empresa, id]);
    if (!preco) return undefined;
    const { documento_id, nome_arquivo, aba, linha, id: precoId, revisado_por, revisado_em, lote_id, lote_arquivo, ...campos } = preco;
    const { rows: revisoes } = await this.client.query<{
      acao: string; dados_antes: object | null; dados_depois: Record<string, unknown> | null; em: string; usuario: string | null;
    }>(`
      SELECT l.acao, l.dados_antes, l.dados_depois, ${instanteIso("l.criado_em")} AS em,
             coalesce(nullif(u.nome, ''), u.email) AS usuario
      FROM log_auditoria l LEFT JOIN usuario u ON u.id = l.usuario_id
      WHERE l.empresa_id = $1 AND l.entidade = 'custo_insumo_referencia' AND l.entidade_id = $2
      ORDER BY l.criado_em DESC, l.id DESC
    `, [this.empresa, precoId]);
    return {
      id: inteiroJson(precoId), ...campos,
      origem: origemDe({ documento_id, nome_arquivo, aba, linha }),
      importacao: importacaoDe({ lote_id, lote_arquivo, aba, linha }), revisado_por, revisado_em,
      linha_planilha: documento_id !== null ? await this.linhaDaPlanilha(documento_id, aba, linha)
        : lote_id ? await this.linhaDaImportacao(lote_id, linha) : [],
      revisoes: revisoes.map((revisao) => {
        const depois = revisao.dados_depois ?? {};
        const { revisao: acao, justificativa, ...resto } = depois;
        return {
          acao: acao ?? revisao.acao, usuario: revisao.usuario, em: revisao.em,
          justificativa: justificativa ?? null, antes: revisao.dados_antes, depois: resto,
        };
      }),
    };
  }

  /** Células da linha importada: o cabeçalho de cada coluna mapeada e o texto original. */
  private async linhaDaImportacao(lote: string, linha: number) {
    const { rows: [atual] } = await this.client.query<{
      celulas: Record<string, { texto: string } | null>; mapeamento: Record<string, number | null>; cabecalhos: (string | null)[];
    }>(`
      SELECT i.celulas, l.mapeamento, l.cabecalhos FROM importacao_linha i
      JOIN importacao_lote l ON l.id = i.lote_id AND l.empresa_id = i.empresa_id
      WHERE i.empresa_id = $1 AND i.lote_id = $2 AND i.numero = $3
    `, [this.empresa, lote, linha]);
    if (!atual) return [];
    return Object.entries(atual.mapeamento)
      .filter((par): par is [string, number] => par[1] !== null)
      .sort((a, b) => a[1] - b[1])
      .map(([campo, coluna]) => ({ coluna: coluna + 1, cabecalho: atual.cabecalhos[coluna] ?? null, valor: atual.celulas[campo]?.texto ?? null }));
  }

  private async linhaDaPlanilha(documento: string, aba: string, linha: number) {
    const { rows: [atual] } = await this.client.query<{ valores: string }>(`
      SELECT valores::text AS valores FROM planilha_linha
      WHERE empresa_id = $1 AND documento_id = $2 AND aba = $3 AND linha = $4
    `, [this.empresa, documento, aba, linha]);
    const valores = atual ? lerValores(atual.valores) : [];
    if (!valores.length) return [];
    const { rows: [acima] } = await this.client.query<{ valores: string }>(`
      SELECT valores::text AS valores FROM planilha_linha
      WHERE empresa_id = $1 AND documento_id = $2 AND aba = $3 AND linha < $4 AND valores ->> 0 = 'Centro de Custo'
      ORDER BY linha DESC LIMIT 1
    `, [this.empresa, documento, aba, linha]);
    return celulasDaLinha(valores, acima ? lerValores(acima.valores) : []);
  }

  async bloquear(id: string) {
    const { rows: [preco] } = await this.client.query<PrecoAtual>(`
      SELECT id::text AS id, status, descricao, unidade, preco_unitario, centro_custo_codigo
      FROM custo_insumo_referencia WHERE empresa_id = $1 AND id = $2 FOR UPDATE
    `, [this.empresa, id]);
    return preco;
  }

  async aplicar(atual: PrecoAtual, plano: PlanoRevisao, usuarioId: string) {
    const campos = CAMPOS_CORRIGIVEIS.filter((campo) => plano.mudancas[campo] !== undefined);
    const valores: unknown[] = [this.empresa, atual.id, plano.status, usuarioId];
    const atribuicoes = campos.map((campo) => {
      valores.push(plano.mudancas[campo]);
      return `${campo} = $${valores.length}${campo === "preco_unitario" ? "::numeric" : ""}`;
    });
    if (plano.mudancas.descricao !== undefined) {
      valores.push(normalizarTexto(plano.mudancas.descricao));
      atribuicoes.push(`descricao_normalizada = $${valores.length}`);
    }
    await this.client.query(`
      UPDATE custo_insumo_referencia
      SET status = $3, revisado_por = $4, revisado_em = clock_timestamp(), atualizado_em = clock_timestamp()${atribuicoes.map((a) => `, ${a}`).join("")}
      WHERE empresa_id = $1 AND id = $2
    `, valores);
    await this.client.query(`
      INSERT INTO log_auditoria (empresa_id, usuario_id, acao, entidade, entidade_id, dados_antes, dados_depois, criado_em)
      VALUES ($1, $2, 'alterar', 'custo_insumo_referencia', $3, $4::jsonb, $5::jsonb, clock_timestamp())
    `, [this.empresa, usuarioId, atual.id, JSON.stringify(plano.antes), JSON.stringify(plano.depois)]);
  }
}
