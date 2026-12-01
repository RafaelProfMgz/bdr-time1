import type { PoolClient } from "pg";
import type {
  LoteGuardado, LotesTransacao, MudancaDaLinha, NovoLote, ResultadoDoLote,
} from "../../application/importacao/lotes";
import type { LinhaDoLote } from "../../domain/importacao/lote";
import { instanteIso } from "../transacao-empresa";

const CAMPOS_DO_LOTE = `l.id, l.estado, l.nome_arquivo, l.formato, l.sha256, l.aba, l.linha_cabecalho, l.separador,
  l.cabecalhos, l.mapeamento, l.alertas, l.total_linhas, l.parametros,
  CASE WHEN l.estado = 'confirmado' THEN jsonb_build_object(
    'criados', l.criados, 'atualizados', l.atualizados, 'ignorados', l.ignorados, 'excluidas', l.excluidas) END AS resultado,
  ${instanteIso("l.criado_em")} AS criado_em,
  CASE WHEN l.confirmado_em IS NOT NULL THEN ${instanteIso("l.confirmado_em")} END AS confirmado_em`;

/** Lote de importação sob o RLS da empresa ativa. Base dos tipos de importação (fornecedores, preços). */
export class LotesTx implements LotesTransacao {
  constructor(protected readonly client: PoolClient, protected readonly empresa: string) {}

  async criarLote(novo: NovoLote, usuarioId: string) {
    const { rows: [criado] } = await this.client.query<{ id: string }>(`
      INSERT INTO importacao_lote (empresa_id, tipo, nome_arquivo, formato, arquivo, sha256, chave, aba, linha_cabecalho,
        separador, cabecalhos, mapeamento, alertas, total_linhas, enviado_por)
      VALUES ($1, $2, $3, $4,
        CASE WHEN EXISTS (SELECT 1 FROM importacao_lote o WHERE o.empresa_id = $1 AND o.sha256 = $6 AND o.arquivo IS NOT NULL)
          THEN NULL ELSE $5::bytea END,
        $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb, $14, $15)
      ON CONFLICT (empresa_id, tipo, chave) DO NOTHING
      RETURNING id
    `, [this.empresa, novo.tipo, novo.nome_arquivo, novo.formato, novo.arquivo, novo.sha256, novo.chave, novo.aba,
      novo.linha_cabecalho, novo.separador, JSON.stringify(novo.cabecalhos), JSON.stringify(novo.mapeamento),
      JSON.stringify(novo.alertas), novo.linhas.length, usuarioId]);
    if (!criado) {
      const { rows: [existente] } = await this.client.query<{ id: string }>(
        "SELECT id FROM importacao_lote WHERE empresa_id = $1 AND tipo = $2 AND chave = $3", [this.empresa, novo.tipo, novo.chave]);
      return { id: existente.id, criado: false };
    }
    await this.client.query(`
      INSERT INTO importacao_linha (empresa_id, lote_id, numero, celulas)
      SELECT $1, $2, l.numero, l.celulas FROM jsonb_to_recordset($3::jsonb) AS l(numero integer, celulas jsonb)
    `, [this.empresa, criado.id, JSON.stringify(novo.linhas.map(({ numero, celulas }) => ({ numero, celulas })))]);
    return { id: criado.id, criado: true };
  }

  async lote(tipo: string, id: string, bloquear = false): Promise<LoteGuardado | undefined> {
    const { rows: [lote] } = await this.client.query<LoteGuardado>(`
      SELECT ${CAMPOS_DO_LOTE} FROM importacao_lote l
      WHERE l.empresa_id = $1 AND l.tipo = $2 AND l.id = $3 ${bloquear ? "FOR UPDATE" : ""}
    `, [this.empresa, tipo, id]);
    return lote;
  }

  async linhas(loteId: string): Promise<LinhaDoLote[]> {
    const { rows } = await this.client.query<LinhaDoLote & { alvo_id: string | null; alvo_versao: string | null }>(`
      SELECT numero, celulas, edicoes, excluida, acao, alvo_id, alvo_versao, resultado, entidade_id, decisoes
      FROM importacao_linha WHERE empresa_id = $1 AND lote_id = $2 ORDER BY numero
    `, [this.empresa, loteId]);
    return rows.map(({ alvo_id, alvo_versao, ...linha }) => ({
      ...linha, alvo: alvo_id && alvo_versao ? { id: alvo_id, versao: alvo_versao } : null,
    }));
  }

  async editarLinha(loteId: string, numero: number, mudanca: MudancaDaLinha) {
    const sets: string[] = [];
    const valores: unknown[] = [this.empresa, loteId, numero];
    const definir = (coluna: string, valor: unknown, tipo = "") => {
      valores.push(valor);
      sets.push(`${coluna} = $${valores.length}${tipo}`);
    };
    if (mudanca.edicoes !== undefined) definir("edicoes", JSON.stringify(mudanca.edicoes), "::jsonb");
    if (mudanca.excluida !== undefined) definir("excluida", mudanca.excluida);
    if (mudanca.decisoes !== undefined) definir("decisoes", JSON.stringify(mudanca.decisoes), "::jsonb");
    if (mudanca.acao !== undefined) definir("acao", mudanca.acao);
    if (mudanca.alvo !== undefined) {
      definir("alvo_id", mudanca.alvo?.id ?? null);
      definir("alvo_versao", mudanca.alvo?.versao ?? null);
    }
    const { rowCount } = await this.client.query(`
      UPDATE importacao_linha SET ${[...sets, "atualizado_em = now()"].join(", ")}
      WHERE empresa_id = $1 AND lote_id = $2 AND numero = $3
    `, valores);
    await this.client.query("UPDATE importacao_lote SET atualizado_em = now() WHERE empresa_id = $1 AND id = $2", [this.empresa, loteId]);
    return rowCount === 1;
  }

  async definirParametros(loteId: string, parametros: Record<string, unknown>) {
    await this.client.query("UPDATE importacao_lote SET parametros = $3::jsonb, atualizado_em = now() WHERE empresa_id = $1 AND id = $2",
      [this.empresa, loteId, JSON.stringify(parametros)]);
  }

  async bloquearConfirmacoes(tipo: string) {
    await this.client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`importacao:${tipo}:${this.empresa}`]);
  }

  async pontoDeRetorno() {
    await this.client.query("SAVEPOINT gravacao_importacao");
  }

  async desfazerAtePonto() {
    await this.client.query("ROLLBACK TO SAVEPOINT gravacao_importacao");
  }

  async concluirLote(loteId: string, usuarioId: string, resultado: ResultadoDoLote,
    linhas: { numero: number; resultado: string; entidade_id: string | null }[]) {
    await this.client.query(`
      UPDATE importacao_linha i SET resultado = l.resultado, entidade_id = l.entidade_id, atualizado_em = now()
      FROM jsonb_to_recordset($3::jsonb) AS l(numero integer, resultado text, entidade_id text)
      WHERE i.empresa_id = $1 AND i.lote_id = $2 AND i.numero = l.numero
    `, [this.empresa, loteId, JSON.stringify(linhas)]);
    await this.client.query(`
      UPDATE importacao_lote SET estado = 'confirmado', criados = $3, atualizados = $4, ignorados = $5, excluidas = $6,
        confirmado_por = $7, confirmado_em = now(), atualizado_em = now()
      WHERE empresa_id = $1 AND id = $2
    `, [this.empresa, loteId, resultado.criados, resultado.atualizados, resultado.ignorados, resultado.excluidas, usuarioId]);
  }
}
