import type { PlanilhaSinapi } from "./layout";

export interface Cliente {
  query(texto: string, valores?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
}

export interface Origem {
  arquivo: string;
  sha256: string;
}

export interface ResumoGravacao {
  substituiu: boolean;
  insumos: number;
  composicoes: number;
  itens: number;
}

export const TAMANHO_LOTE = 2000;

async function emLotes<T>(linhas: readonly T[], gravar: (lote: readonly T[]) => Promise<void>): Promise<void> {
  for (let i = 0; i < linhas.length; i += TAMANHO_LOTE) await gravar(linhas.slice(i, i + TAMANHO_LOTE));
}

/**
 * Grava a referência dentro da transação de quem chama. A referência anterior do mesmo trio (UF, mês, regime)
 * sai inteira (cascata) antes da nova entrar; se algo falhar, o rollback devolve a anterior.
 */
export async function gravar(db: Cliente, planilha: PlanilhaSinapi, origem: Origem): Promise<ResumoGravacao> {
  const { uf, mes, regime } = planilha.pedido;
  const apagada = await db.query(
    "DELETE FROM sinapi_referencia WHERE uf = $1 AND mes = ($2::text || '-01')::date AND regime = $3",
    [uf, mes, regime],
  );
  const { rows } = await db.query(
    `INSERT INTO sinapi_referencia (uf, mes, regime, arquivo, sha256)
     VALUES ($1, ($2::text || '-01')::date, $3, $4, $5) RETURNING id::text AS id`,
    [uf, mes, regime, origem.arquivo, origem.sha256],
  );
  const id = rows[0]?.id as string;

  await emLotes(planilha.insumos, async (lote) => {
    await db.query(
      `INSERT INTO sinapi_insumo (referencia_id, codigo, descricao, unidade, classificacao, origem_preco, preco, linha)
       SELECT $1::bigint, * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::numeric[], $8::int[])`,
      [id, lote.map((i) => i.codigo), lote.map((i) => i.descricao), lote.map((i) => i.unidade), lote.map((i) => i.classificacao),
        lote.map((i) => i.origemPreco), lote.map((i) => i.preco), lote.map((i) => i.linha)],
    );
  });
  await emLotes(planilha.composicoes, async (lote) => {
    await db.query(
      `INSERT INTO sinapi_composicao (referencia_id, codigo, descricao, unidade, grupo, situacao, custo, percentual_as, linha)
       SELECT $1::bigint, * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::numeric[], $8::numeric[], $9::int[])`,
      [id, lote.map((c) => c.codigo), lote.map((c) => c.descricao), lote.map((c) => c.unidade), lote.map((c) => c.grupo),
        lote.map((c) => c.situacao), lote.map((c) => c.custo), lote.map((c) => c.percentualAs), lote.map((c) => c.linha)],
    );
  });
  await emLotes(planilha.itens, async (lote) => {
    await db.query(
      `INSERT INTO sinapi_composicao_item
         (referencia_id, composicao_codigo, ordem, insumo_codigo, composicao_filha_codigo, descricao, unidade, coeficiente, linha)
       SELECT $1::bigint, * FROM unnest($2::text[], $3::int[], $4::text[], $5::text[], $6::text[], $7::text[], $8::numeric[], $9::int[])`,
      [id, lote.map((i) => i.composicao), lote.map((i) => i.ordem),
        lote.map((i) => (i.tipo === "insumo" ? i.codigo : null)), lote.map((i) => (i.tipo === "composicao" ? i.codigo : null)),
        lote.map((i) => i.descricao), lote.map((i) => i.unidade), lote.map((i) => i.coeficiente), lote.map((i) => i.linha)],
    );
  });
  return {
    substituiu: (apagada.rowCount ?? 0) > 0,
    insumos: planilha.insumos.length,
    composicoes: planilha.composicoes.length,
    itens: planilha.itens.length,
  };
}
