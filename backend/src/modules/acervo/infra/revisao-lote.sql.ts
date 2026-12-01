import { FAIXAS, UNIDADES_CONHECIDAS } from "../domain/revisao-lote";

/**
 * Parâmetros fixos das consultas: $1 empresa, $2 documento (nulo = todos), $3 aba (nula = todas),
 * $4 unidades conhecidas e $5..$7 limites das faixas.
 */
export const parametrosDaBase = (empresa: string, documentoId: number | null, aba: string | null) => [
  empresa, documentoId, aba, [...UNIDADES_CONHECIDAS],
  FAIXAS.valorUnitarioMaximo, FAIXAS.quantidadeMaxima, FAIXAS.totalMaximo,
];

export const linhasMarcadas = `
  base AS (
    SELECT 'preco'::text AS tabela, c.id, c.documento_id, c.aba, c.linha, c.descricao, c.unidade,
           c.preco_unitario AS valor, c.quantidade, c.custo_orcado AS total, c.status
    FROM custo_insumo_referencia c
    WHERE c.empresa_id = $1 AND ($2::int IS NULL OR c.documento_id = $2) AND ($3::text IS NULL OR c.aba = $3)
      AND EXISTS (SELECT 1 FROM documento d WHERE d.id = c.documento_id AND d.empresa_id = $1 AND d.status <> 'superado')
    UNION ALL
    SELECT 'item'::text, i.id, i.documento_id, i.aba, i.linha, i.descricao, i.unidade,
           i.custo_unitario, i.quantidade, i.custo_total, i.status
    FROM item_planilha i
    WHERE i.empresa_id = $1 AND ($2::int IS NULL OR i.documento_id = $2) AND ($3::text IS NULL OR i.aba = $3)
      AND EXISTS (SELECT 1 FROM documento d WHERE d.id = i.documento_id AND d.empresa_id = $1 AND d.status <> 'superado')
  ),
  marcada AS (
    SELECT b.*, array_remove(ARRAY[
      CASE WHEN btrim(b.descricao) = '' THEN 'descricao_vazia' END,
      CASE WHEN CASE WHEN b.unidade IS NULL OR btrim(b.unidade) = ''
                     THEN b.valor IS NOT NULL OR b.quantidade IS NOT NULL
                     ELSE lower(btrim(b.unidade)) <> ALL ($4::text[]) END
           THEN 'unidade_desconhecida' END,
      CASE WHEN b.valor < 0 OR b.valor > $5::numeric OR b.quantidade < 0 OR b.quantidade > $6::numeric
                OR b.total < 0 OR b.total > $7::numeric
           THEN 'valor_fora_da_faixa' END
    ], NULL) AS alertas
    FROM base b
  )`;

const contagens = `
  count(*)::int AS total,
  count(*) FILTER (WHERE m.status = 'pendente')::int AS pendentes,
  count(*) FILTER (WHERE m.status = 'aprovado')::int AS aprovados,
  count(*) FILTER (WHERE m.status = 'corrigido')::int AS corrigidos,
  count(*) FILTER (WHERE m.status = 'rejeitado')::int AS rejeitados,
  count(*) FILTER (WHERE m.status = 'pendente' AND cardinality(m.alertas) > 0)::int AS com_alerta`;

const abasPendentes = `
  WITH ${linhasMarcadas}
  SELECT m.documento_id, d.nome_arquivo, m.aba, ${contagens}
  FROM marcada m
  JOIN documento d ON d.id = m.documento_id AND d.empresa_id = $1
  WHERE ($8::text IS NULL OR d.nome_arquivo ILIKE $8 OR m.aba ILIKE $8)
  GROUP BY m.documento_id, d.nome_arquivo, m.aba
  HAVING count(*) FILTER (WHERE m.status = 'pendente') > 0`;

export const listarAbas = `${abasPendentes}
  ORDER BY pendentes DESC, nome_arquivo, aba, documento_id
  LIMIT $9 OFFSET $10`;

export const contarAbas = `SELECT count(*)::int AS total FROM (${abasPendentes}) t`;

export const resumirAba = `
  WITH ${linhasMarcadas}
  SELECT m.documento_id, d.nome_arquivo, m.aba, ${contagens}
  FROM marcada m
  JOIN documento d ON d.id = m.documento_id AND d.empresa_id = $1
  GROUP BY m.documento_id, d.nome_arquivo, m.aba`;

const colunasDaLinha = `
  m.tabela, m.id::text AS id, m.linha, m.descricao, m.unidade, m.valor::text AS valor,
  m.quantidade::text AS quantidade, m.total::text AS total, m.status, m.alertas`;

export const linhasComAlerta = `
  WITH ${linhasMarcadas}
  SELECT ${colunasDaLinha}
  FROM marcada m
  WHERE m.status = 'pendente' AND cardinality(m.alertas) > 0
  ORDER BY m.tabela, m.linha, m.id
  LIMIT $8`;

export const amostraSemAlerta = `
  WITH ${linhasMarcadas},
  elegivel AS (
    SELECT m.*, ntile($8::int) OVER (ORDER BY m.tabela, m.linha, m.id) AS grupo
    FROM marcada m
    WHERE m.status = 'pendente' AND cardinality(m.alertas) = 0
  )
  SELECT DISTINCT ON (m.grupo) ${colunasDaLinha}
  FROM elegivel m
  ORDER BY m.grupo, m.tabela, m.linha, m.id`;

export const aprovarAba = `
  WITH ${linhasMarcadas},
  alvo AS (
    SELECT m.tabela, m.id FROM marcada m
    WHERE m.status = 'pendente' AND ($8::boolean OR cardinality(m.alertas) = 0)
  ),
  preco AS (
    UPDATE custo_insumo_referencia c
    SET status = 'aprovado', revisado_por = $9::uuid, revisado_em = clock_timestamp(), atualizado_em = clock_timestamp()
    FROM alvo
    WHERE alvo.tabela = 'preco' AND c.id = alvo.id AND c.empresa_id = $1 AND c.status = 'pendente'
    RETURNING c.id
  ),
  item AS (
    UPDATE item_planilha i
    SET status = 'aprovado', revisado_por = $9::uuid, revisado_em = clock_timestamp(), atualizado_em = clock_timestamp()
    FROM alvo
    WHERE alvo.tabela = 'item' AND i.id = alvo.id AND i.empresa_id = $1 AND i.status = 'pendente'
    RETURNING i.id
  ),
  auditoria AS (
    INSERT INTO log_auditoria (empresa_id, usuario_id, acao, entidade, entidade_id, dados_antes, dados_depois, criado_em)
    SELECT $1, $9::uuid, 'alterar', t.entidade, t.id::text, $10::jsonb, $11::jsonb, clock_timestamp()
    FROM (
      SELECT 'custo_insumo_referencia'::text AS entidade, id FROM preco
      UNION ALL
      SELECT 'item_planilha'::text, id FROM item
    ) t
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM marcada)::int AS existentes,
         ((SELECT count(*) FROM preco) + (SELECT count(*) FROM item))::int AS aprovadas,
         (SELECT count(*) FROM marcada m WHERE m.status = 'pendente' AND cardinality(m.alertas) > 0
            AND NOT $8::boolean)::int AS ignoradas_com_alerta`;
