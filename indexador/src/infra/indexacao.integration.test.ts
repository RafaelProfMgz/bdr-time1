import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { Pool } from "pg";
import { Indexador } from "../application/indexador";
import { INDICES, SUFIXOS } from "../domain/indices";
import { IndexacaoPostgres } from "./indexacao-postgres";
import { criarIndices } from "./meili-indexacao";
import { TravaPostgres } from "./trava-postgres";

// Integração real, com o PostgreSQL do Compose (migrações aplicadas) e um Meilisearch descartável.
// TRACO_POSTGRES_HOST (+ _PORT, _USER, _PASSWORD, _DB) e TRACO_INDEXACAO_MEILI_URL / TRACO_INDEXACAO_MEILI_KEY (chave mestra).
const host = process.env.TRACO_POSTGRES_HOST;
const meiliUrl = process.env.TRACO_INDEXACAO_MEILI_URL;
const meiliChave = process.env.TRACO_INDEXACAO_MEILI_KEY ?? "";
const opcoes = { skip: host && meiliUrl ? false : "defina TRACO_POSTGRES_HOST e TRACO_INDEXACAO_MEILI_URL para rodar contra o Compose" };

const run = randomUUID().replaceAll("-", "").slice(0, 12);
const prefixo = `idx_it_${run}`;
const dono = new Pool({
  host, port: Number(process.env.TRACO_POSTGRES_PORT ?? "5432"), database: process.env.TRACO_POSTGRES_DB ?? "traco",
  user: process.env.TRACO_POSTGRES_USER ?? "traco", password: process.env.TRACO_POSTGRES_PASSWORD ?? "traco_local",
});
const empresas: Record<"A" | "B", string> = { A: "", B: "" };
const esperado = { itens: 2, textos: 2, obras: 1, orcamentos: 1, historico: 1 };

async function um<T>(sql: string, parametros: unknown[]) {
  return (await dono.query(sql, parametros)).rows[0] as T;
}

async function semear(nome: "A" | "B") {
  const empresa = (await um<{ id: string }>(
    "INSERT INTO empresa (nome, plano_id) SELECT $1, id FROM plano WHERE codigo = 'free' RETURNING id", [`Indexação ${nome} ${run}`])).id;
  const obra = (await um<{ id: number }>(
    "INSERT INTO obra (empresa_id, nome, tipologia, area_m2) VALUES ($1, $2, 'Galpão', 1500) RETURNING id", [empresa, `Obra ${nome}`])).id;
  const documento = (await um<{ id: number }>(
    `INSERT INTO documento (empresa_id, obra_id, nome_arquivo, s3_key, sha256, status, metadados)
     VALUES ($1, $2, 'a.pdf', $3, $4, 'concluido', '{"leitura":{"em":"2026-11-30T10:00:00Z"}}') RETURNING id`,
    [empresa, obra, `idx/${run}/${nome}`, `${run}${nome}`.padEnd(64, "0")])).id;
  for (const [linha, status] of [[1, "aprovado"], [2, "corrigido"], [3, "pendente"]] as const) {
    await dono.query(
      "INSERT INTO item_planilha (empresa_id, obra_id, documento_id, aba, linha, descricao, status) VALUES ($1, $2, $3, 'A', $4, $5, $6)",
      [empresa, obra, documento, linha, `Item ${nome} ${linha}`, status]);
  }
  for (const parte of [1, 2]) {
    await dono.query(
      "INSERT INTO documento_texto (empresa_id, obra_id, documento_id, parte, metodo, texto) VALUES ($1, $2, $3, $4, 'pdf', $5)",
      [empresa, obra, documento, parte, `Texto ${nome} ${parte}`]);
  }
  await dono.query("INSERT INTO orcamento (empresa_id, codigo, titulo) VALUES ($1, $2, $3)", [empresa, `O-${run}`, `Orçamento ${nome}`]);
  await dono.query(
    "INSERT INTO centro_custo (empresa_id, documento_id, aba, linha, codigo, nome) VALUES ($1, $2, 'A', 1, '102', $3)",
    [empresa, documento, `Centro ${nome}`]);
  return empresa;
}

async function meili(metodo: string, caminho: string, corpo?: unknown) {
  const resposta = await fetch(`${meiliUrl}${caminho}`, {
    method: metodo, headers: { "Content-Type": "application/json", Authorization: `Bearer ${meiliChave}` },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  return await resposta.json() as Record<string, unknown>;
}

async function porEmpresa(sufixo: string, base = prefixo) {
  const resposta = await meili("POST", `/indexes/${base}${sufixo}/search`, { q: "", limit: 0, facets: ["empresa_id"] });
  return (resposta.facetDistribution as { empresa_id: Record<string, number> }).empresa_id;
}

const prefixoAtivo = `${prefixo}_a`;
const indexador = (modo: "homologacao" | "ativo" = "homologacao") => new Indexador(
  new IndexacaoPostgres(dono),
  criarIndices({ url: meiliUrl ?? "", chave: meiliChave, timeoutMs: 5000 }, modo === "ativo" ? prefixoAtivo : prefixo),
  { modo },
);
const sufixos: Record<string, string> = {
  itens: "", textos: "_textos", obras: "_obras", orcamentos: "_orcamentos", historico: "_historico",
};

before(async () => {
  if (opcoes.skip) return;
  empresas.A = await semear("A");
  empresas.B = await semear("B");
});

after(async () => {
  if (opcoes.skip) {
    await dono.end();
    return;
  }
  for (const indice of INDICES) {
    await meili("DELETE", `/indexes/${prefixo}${SUFIXOS[indice]}`);
    await meili("DELETE", `/indexes/${prefixoAtivo}${SUFIXOS[indice]}`);
  }
  await dono.query("DELETE FROM empresa WHERE id = ANY($1::uuid[])", [[empresas.A, empresas.B]]);
  await dono.end();
});

test("homologação indexa cada empresa só com os seus documentos e reprocessar não duplica", opcoes, async () => {
  const antes = Number((await dono.query("SELECT count(*) AS n FROM item_busca_pendente")).rows[0].n);
  await indexador().homologar();
  await indexador().homologar();
  for (const [nome, sufixo] of Object.entries(sufixos)) {
    const contagem = await porEmpresa(sufixo);
    for (const empresa of Object.values(empresas)) {
      assert.equal(contagem[empresa], esperado[nome as keyof typeof esperado], `${nome}: ${empresa}`);
    }
  }
  // Os marcadores ficam como estavam: a homologação não consome a fila.
  assert.equal(Number((await dono.query("SELECT count(*) AS n FROM item_busca_pendente")).rows[0].n), antes);
});

test("o filtro por empresa_id do índice de itens nunca devolve documento de outra empresa", opcoes, async () => {
  const resposta = await meili("POST", `/indexes/${prefixo}/search`, {
    q: "Item", filter: `empresa_id = "${empresas.A}"`, limit: 100, attributesToRetrieve: ["id"],
  });
  const ids = (resposta.hits as { id: string }[]).map((hit) => hit.id).sort();
  const doBanco = (await dono.query(
    "SELECT id::text FROM item_planilha WHERE empresa_id = $1 AND status IN ('aprovado', 'corrigido')", [empresas.A],
  )).rows.map((r: { id: string }) => r.id).sort();
  assert.deepEqual(ids, doBanco);
});

test("modo ativo drena os marcadores e a contagem por empresa no Meilisearch bate com a do banco", opcoes, async () => {
  const ativo = indexador("ativo");
  assert.ok(await ativo.drenar(() => true) > 0);
  assert.equal(await ativo.drenar(() => true), 0);
  const consultaveis = (await dono.query(
    `SELECT i.empresa_id, count(*)::int AS n FROM item_planilha i JOIN documento d ON d.id = i.documento_id
     WHERE i.empresa_id = ANY($1::uuid[]) AND i.status IN ('aprovado', 'corrigido') AND d.status <> 'superado' GROUP BY i.empresa_id`,
    [[empresas.A, empresas.B]],
  )).rows as { empresa_id: string; n: number }[];
  const itens = await porEmpresa("", prefixoAtivo);
  for (const { empresa_id, n } of consultaveis) assert.equal(itens[empresa_id], n, `itens no banco: ${empresa_id}`);
  for (const [nome, sufixo] of Object.entries(sufixos)) {
    const contagem = await porEmpresa(sufixo, prefixoAtivo);
    for (const empresa of Object.values(empresas)) {
      assert.equal(contagem[empresa], esperado[nome as keyof typeof esperado], `${nome}: ${empresa}`);
    }
  }
  assert.equal(Number((await dono.query("SELECT count(*) AS n FROM item_busca_pendente")).rows[0].n), 0);
});

test("a trava no Postgres impede duas instâncias ao mesmo tempo", opcoes, async () => {
  const config = {
    host, port: Number(process.env.TRACO_POSTGRES_PORT ?? "5432"), database: process.env.TRACO_POSTGRES_DB ?? "traco",
    user: process.env.TRACO_POSTGRES_USER ?? "traco", password: process.env.TRACO_POSTGRES_PASSWORD ?? "traco_local",
  };
  const primeira = new TravaPostgres(config);
  const segunda = new TravaPostgres(config);
  assert.equal(await primeira.tentar(), true);
  assert.equal(await segunda.tentar(), false);
  await primeira.liberar();
  assert.equal(await segunda.tentar(), true);
  await segunda.liberar();
});
