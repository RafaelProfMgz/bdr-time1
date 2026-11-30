import { DatabaseError, type Pool, type PoolClient } from "pg";
import {
  BancoErro, ErroTransitorio, type DadosIndexacao, type FonteVarredura, type Pagina, type Pendentes,
} from "../application/portas";
import {
  documentoHistorico, documentoItem, documentoObra, documentoOrcamento, documentoTexto, numeroDoCampo,
  TABELAS_HISTORICO, type Documento,
} from "../domain/documentos";
import {
  CAMPOS_MEDIDOS, DOCUMENTOS_POR_LOTE, ITENS_POR_ORCAMENTO, STATUS_CONSULTAVEIS, TAMANHO_LOTE,
} from "../domain/indices";

/** Mesma chave do legado: o Nest e o Python nunca consomem a fila de itens ao mesmo tempo. */
const BLOQUEIO_INDICE = "SELECT pg_advisory_xact_lock(761131914)";
const PENDENTE = "(indexado_em IS NULL OR indexado_em < atualizado_em)";
const LIDO_EM = "(metadados #>> '{leitura,em}')";
const TEXTO_INDEXADO = "(metadados ->> 'texto_indexado')";
const CONSULTAVEL = `i.status = ANY($STATUS) AND d.status <> 'superado'`;

type Linha = Record<string, unknown>;
interface Cliente {
  query(sql: string, valores?: unknown[]): Promise<{ rows: unknown[] }>;
}

const ALTERADOS = {
  obra: { tabela: "obra", tipoId: "int" },
  orcamento: { tabela: "orcamento", tipoId: "uuid" },
} as const;

function envolver(erro: unknown): unknown {
  if (erro instanceof ErroTransitorio) return erro;
  const codigo = (erro as { code?: unknown } | null)?.code;
  if (erro instanceof DatabaseError || typeof codigo === "string") {
    return new BancoErro(erro instanceof Error ? erro.message : "Falha no PostgreSQL");
  }
  return erro;
}

/** Conexão do dono do banco (como o `migration_url` do legado): lê todas as empresas e grava os marcadores. */
export class IndexacaoPostgres implements DadosIndexacao {
  constructor(private readonly pool: Pick<Pool, "connect" | "query">) {}

  private async transacao<T>(executar: (cliente: Cliente) => Promise<T>): Promise<T> {
    let cliente: PoolClient;
    try {
      cliente = await this.pool.connect();
    } catch (erro) {
      throw envolver(erro);
    }
    let descartar = false;
    try {
      await cliente.query("BEGIN");
      const resultado = await executar(cliente);
      await cliente.query("COMMIT");
      return resultado;
    } catch (erro) {
      try {
        await cliente.query("ROLLBACK");
      } catch {
        descartar = true;
      }
      throw envolver(erro);
    } finally {
      cliente.release(descartar);
    }
  }

  private async consultar(sql: string, parametros: unknown[] = []): Promise<Linha[]> {
    try {
      return (await this.pool.query(sql, parametros)).rows as Linha[];
    } catch (erro) {
      throw envolver(erro);
    }
  }

  async semearItensPendentes(): Promise<void> {
    await this.transacao(async (c) => {
      await c.query(BLOQUEIO_INDICE);
      await semear(c);
    });
  }

  async indexarItens(escrever: (documentos: Documento[], removidos: string[]) => Promise<void>): Promise<number> {
    return this.transacao(async (c) => {
      // Um consumidor por vez, inclusive se o serviço for reiniciado com sobreposição.
      await c.query(BLOQUEIO_INDICE);
      const eventos = (await c.query("SELECT id, item_id FROM item_busca_pendente ORDER BY id LIMIT $1", [TAMANHO_LOTE]))
        .rows as { id: string; item_id: string }[];
      if (!eventos.length) return 0;
      const ids = [...new Set(eventos.map((e) => String(e.item_id)))];
      const documentos = (await itens(c, "i.id = ANY($2::bigint[])", [ids])).map(documentoItem);
      const presentes = new Set(documentos.map((d) => d.id));
      await escrever(documentos, ids.filter((id) => !presentes.has(id)).sort());
      await c.query("DELETE FROM item_busca_pendente WHERE id = ANY($1::bigint[])", [eventos.map((e) => e.id)]);
      return eventos.length;
    });
  }

  async indexarAlterados(tipo: "obra" | "orcamento", escrever: (documentos: Documento[]) => Promise<void>): Promise<number> {
    const { tabela, tipoId } = ALTERADOS[tipo];
    return this.transacao(async (c) => {
      const ids = ((await c.query(
        `SELECT id FROM ${tabela} WHERE ${PENDENTE} ORDER BY atualizado_em LIMIT $1 FOR UPDATE SKIP LOCKED`, [TAMANHO_LOTE],
      )).rows as { id: unknown }[]).map((r) => r.id);
      if (!ids.length) return 0;
      const documentos = tipo === "obra" ? await documentosObras(c, ids as number[]) : await documentosOrcamentos(c, ids as string[]);
      await escrever(documentos);
      // `atualizado_em` repetido: o marcador acompanha a versão lida e a linha não volta a ficar pendente.
      await c.query(
        `UPDATE ${tabela} SET indexado_em = atualizado_em, atualizado_em = atualizado_em WHERE id = ANY($1::${tipoId}[])`, [ids],
      );
      return ids.length;
    });
  }

  async indexarTextos(escrever: (documentoId: number, documentos: Documento[]) => Promise<void>): Promise<number> {
    return this.transacao(async (c) => {
      const lidos = (await c.query(
        `SELECT id, ${LIDO_EM} AS lido_em FROM documento
         WHERE ${LIDO_EM} IS NOT NULL AND ${TEXTO_INDEXADO} IS DISTINCT FROM ${LIDO_EM}
         ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`, [DOCUMENTOS_POR_LOTE],
      )).rows as { id: number; lido_em: string }[];
      for (const doc of lidos) {
        await escrever(doc.id, (await textos(c, [doc.id])).map(documentoTexto));
        await c.query(
          "UPDATE documento SET metadados = metadados || jsonb_build_object('texto_indexado', $2::text) WHERE id = $1",
          [doc.id, doc.lido_em],
        );
      }
      return lidos.length;
    });
  }

  async indexarHistorico(escrever: (documentos: Documento[]) => Promise<void>, lote = 1000): Promise<number> {
    let total = 0;
    for (const tabela of Object.keys(TABELAS_HISTORICO)) {
      total += await this.transacao(async (c) => {
        const linhas = (await c.query(
          `SELECT t.*, d.nome_arquivo AS arquivo FROM ${tabela} t JOIN documento d ON d.id = t.documento_id
           WHERE (t.indexado_em IS NULL OR t.indexado_em < t.atualizado_em)
           ORDER BY t.id LIMIT $1 FOR UPDATE OF t SKIP LOCKED`, [lote],
        )).rows as Linha[];
        if (!linhas.length) return 0;
        await escrever(linhas.map((r) => documentoHistorico(tabela, r)));
        await c.query(
          `UPDATE ${tabela} SET indexado_em = atualizado_em, atualizado_em = atualizado_em WHERE id = ANY($1::bigint[])`,
          [linhas.map((r) => r.id)],
        );
        return linhas.length;
      });
    }
    return total;
  }

  async marcarTudo(): Promise<Pendentes> {
    await this.transacao(async (c) => {
      await c.query(BLOQUEIO_INDICE);
      await semear(c);
      await c.query(`UPDATE documento SET metadados = metadados - 'texto_indexado' WHERE ${LIDO_EM} IS NOT NULL`);
      for (const tabela of ["obra", "orcamento", ...Object.keys(TABELAS_HISTORICO)]) {
        await c.query(`UPDATE ${tabela} SET indexado_em = NULL, atualizado_em = atualizado_em`);
      }
    });
    return this.pendentes();
  }

  async pendentes(): Promise<Pendentes> {
    const contar = async (sql: string) => Number((await this.consultar(sql))[0]?.n ?? 0);
    let historico = 0;
    for (const tabela of Object.keys(TABELAS_HISTORICO)) {
      historico += await contar(`SELECT count(*) AS n FROM ${tabela} WHERE ${PENDENTE}`);
    }
    return {
      itens: await contar("SELECT count(*) AS n FROM item_busca_pendente"),
      textos: await contar(`SELECT count(*) AS n FROM documento WHERE ${LIDO_EM} IS NOT NULL AND ${TEXTO_INDEXADO} IS DISTINCT FROM ${LIDO_EM}`),
      obras: await contar(`SELECT count(*) AS n FROM obra WHERE ${PENDENTE}`),
      orcamentos: await contar(`SELECT count(*) AS n FROM orcamento WHERE ${PENDENTE}`),
      historico,
    };
  }

  async varrer(fonte: FonteVarredura, apos: string | null, limite: number): Promise<Pagina> {
    const c: Cliente = this.pool;
    try {
      if (fonte === "itens") {
        const linhas = await itens(c, "($2::bigint IS NULL OR i.id > $2::bigint) ORDER BY i.id LIMIT $3", [apos, limite]);
        return pagina(linhas.map(documentoItem), linhas, limite);
      }
      if (fonte === "textos") {
        const tamanho = Math.min(limite, DOCUMENTOS_POR_LOTE);
        const ids = (await c.query(
          `SELECT id FROM documento WHERE ${LIDO_EM} IS NOT NULL AND ($1::int IS NULL OR id > $1::int) ORDER BY id LIMIT $2`,
          [apos, tamanho],
        )).rows as { id: number }[];
        const documentos = ids.length ? (await textos(c, ids.map((r) => r.id))).map(documentoTexto) : [];
        return { documentos, proximo: ids.length < tamanho ? null : String(ids[ids.length - 1]?.id) };
      }
      const alterado = ALTERADOS[fonte === "obras" ? "obra" : "orcamento"];
      const ids = ((await c.query(
        `SELECT id FROM ${alterado.tabela} WHERE ($1::${alterado.tipoId} IS NULL OR id > $1::${alterado.tipoId}) ORDER BY id LIMIT $2`,
        [apos, limite],
      )).rows as { id: unknown }[]).map((r) => r.id);
      const documentos = !ids.length ? []
        : fonte === "obras" ? await documentosObras(c, ids as number[]) : await documentosOrcamentos(c, ids as string[]);
      return { documentos, proximo: ids.length < limite ? null : String(ids[ids.length - 1]) };
    } catch (erro) {
      throw envolver(erro);
    }
  }

  async varrerHistorico(tabela: string, apos: string | null, limite: number): Promise<Pagina> {
    if (!(tabela in TABELAS_HISTORICO)) throw new Error(`tabela de histórico desconhecida: ${tabela}`);
    const linhas = await this.consultar(
      `SELECT t.*, d.nome_arquivo AS arquivo FROM ${tabela} t JOIN documento d ON d.id = t.documento_id
       WHERE ($1::bigint IS NULL OR t.id > $1::bigint) ORDER BY t.id LIMIT $2`, [apos, limite],
    );
    return pagina(linhas.map((r) => documentoHistorico(tabela, r)), linhas, limite);
  }
}

function pagina(documentos: Documento[], linhas: Linha[], limite: number): Pagina {
  return { documentos, proximo: linhas.length < limite ? null : String(linhas[linhas.length - 1]?.id) };
}

async function semear(c: Cliente) {
  await c.query(
    `INSERT INTO item_busca_pendente (item_id)
     SELECT i.id FROM item_planilha i JOIN documento d ON d.id = i.documento_id AND d.empresa_id = i.empresa_id
     WHERE ${CONSULTAVEL.replace("$STATUS", "$1")}
       AND i.id NOT IN (SELECT item_id FROM item_busca_pendente)`,
    [STATUS_CONSULTAVEIS],
  );
}

/** `$1` são os status consultáveis; `condicao` e `parametros` começam em `$2`. */
async function itens(c: Cliente, condicao: string, parametros: unknown[]): Promise<Linha[]> {
  const sql = `SELECT i.id, i.empresa_id, i.obra_id, i.descricao, i.descricao_normalizada, i.unidade, i.quantidade,
      ins.id AS insumo_id, ins.codigo AS insumo_codigo, ins.descricao AS insumo_nome
    FROM item_planilha i
    JOIN documento d ON d.id = i.documento_id AND d.empresa_id = i.empresa_id
    LEFT JOIN insumo ins ON ins.id = i.insumo_id AND ins.empresa_id = i.empresa_id
    WHERE ${CONSULTAVEL.replace("$STATUS", "$1")} AND ${condicao}`;
  return (await c.query(sql, [STATUS_CONSULTAVEIS, ...parametros])).rows as Linha[];
}

async function textos(c: Cliente, documentoIds: number[]): Promise<Linha[]> {
  return (await c.query(
    `SELECT t.id, t.empresa_id, t.obra_id, t.documento_id, t.texto, d.nome_arquivo
     FROM documento_texto t JOIN documento d ON d.id = t.documento_id
     WHERE t.documento_id = ANY($1::int[]) ORDER BY t.documento_id, t.id`, [documentoIds],
  )).rows as Linha[];
}

async function documentosObras(c: Cliente, ids: number[]): Promise<Documento[]> {
  const obras = (await c.query(
    `SELECT id, empresa_id, nome, codigo, tipologia, cidade, uf, ano, status, area_m2 FROM obra WHERE id = ANY($1::int[]) ORDER BY id`,
    [ids],
  )).rows as Linha[];
  const medidas = new Map<number, Record<string, number | null>>();
  const extraidos = (await c.query(
    `SELECT obra_id, campo, valor FROM campo_extraido
     WHERE obra_id = ANY($1::int[]) AND campo = ANY($2::text[]) AND status = ANY($3::text[]) ORDER BY id`,
    [ids, [...CAMPOS_MEDIDOS], STATUS_CONSULTAVEIS],
  )).rows as { obra_id: number; campo: string; valor: string | null }[];
  for (const { obra_id, campo, valor } of extraidos) {
    const atual = medidas.get(obra_id) ?? {};
    atual[campo] = numeroDoCampo(valor);
    medidas.set(obra_id, atual);
  }
  return obras.map((o) => documentoObra(o, medidas.get(o.id as number)));
}

async function documentosOrcamentos(c: Cliente, ids: string[]): Promise<Documento[]> {
  const itensPorOrcamento = new Map<string, string[]>();
  for (const r of (await c.query(
    "SELECT orcamento_id, descricao FROM orcamento_item WHERE orcamento_id = ANY($1::uuid[]) ORDER BY orcamento_id, ordem", [ids],
  )).rows as { orcamento_id: string; descricao: string }[]) {
    const lista = itensPorOrcamento.get(r.orcamento_id) ?? [];
    if (lista.length < ITENS_POR_ORCAMENTO) lista.push(r.descricao);
    itensPorOrcamento.set(r.orcamento_id, lista);
  }
  const obrasPorOrcamento = new Map<string, string[]>();
  for (const r of (await c.query(
    `SELECT r.orcamento_id, o.nome FROM orcamento_referencia r JOIN obra o ON o.id = r.obra_id
     WHERE r.orcamento_id = ANY($1::uuid[]) ORDER BY r.orcamento_id, r.obra_id`, [ids],
  )).rows as { orcamento_id: string; nome: string }[]) {
    obrasPorOrcamento.set(r.orcamento_id, [...(obrasPorOrcamento.get(r.orcamento_id) ?? []), r.nome]);
  }
  const linhas = (await c.query(
    `SELECT id, empresa_id, codigo, titulo, status, pedido_texto, criado_em FROM orcamento WHERE id = ANY($1::uuid[]) ORDER BY id`,
    [ids],
  )).rows as Linha[];
  return linhas.map((r) => documentoOrcamento(r, itensPorOrcamento.get(r.id as string), obrasPorOrcamento.get(r.id as string)));
}
