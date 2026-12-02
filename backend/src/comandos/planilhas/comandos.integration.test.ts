import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client, Pool } from "pg";
import { popular } from "../popular-ficticio";
import { AleatorioPython } from "./aleatorio-python";
import { TextoFicticio } from "./ficticio-texto";
import { executar, importar, LIMITE_PADRAO_MB, lerLimiteBytes, naTransacaoDaEmpresa, type ConfigBanco } from "./importar";
import { gerarPlanilhasFicticias } from "./planilha-ficticia";

// Integração real, com o PostgreSQL do Compose (migrações aplicadas).
// TRACO_POSTGRES_HOST (+ _PORT, _USER, _PASSWORD, _DB) é o dono do banco; o papel de runtime vem de
// TRACO_POSTGRES_APP_USER / TRACO_POSTGRES_APP_PASSWORD (padrão traco_app / traco_app_local).
const host = process.env.TRACO_POSTGRES_HOST;
const opcoes = { skip: host ? false : "defina TRACO_POSTGRES_HOST para rodar contra o Compose" };

const dono = {
  host,
  port: Number(process.env.TRACO_POSTGRES_PORT ?? "5432"),
  database: process.env.TRACO_POSTGRES_DB ?? "traco",
  user: process.env.TRACO_POSTGRES_USER ?? "traco",
  password: process.env.TRACO_POSTGRES_PASSWORD ?? "traco_local",
};
const app: ConfigBanco = {
  host: host ?? "",
  port: dono.port,
  database: dono.database,
  user: process.env.TRACO_POSTGRES_APP_USER ?? "traco_app",
  password: process.env.TRACO_POSTGRES_APP_PASSWORD ?? "traco_app_local",
};

const pool = new Pool(dono);
const empresas: string[] = [];
let pasta = "";

async function novaEmpresa(nome: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO empresa (nome, plano_id) SELECT $1, id FROM plano ORDER BY criado_em LIMIT 1 RETURNING id",
    [`${nome} ${randomUUID().slice(0, 8)}`],
  );
  const id = (rows[0] as { id: string }).id;
  empresas.push(id);
  return id;
}

const contar = (empresaId: string, tabela: string) =>
  naTransacaoDaEmpresa(app, empresaId, true, async (db) => Number(((await db.query(`SELECT count(*) AS n FROM ${tabela}`)).rows[0] as { n: string }).n));

before(async () => {
  if (opcoes.skip) return;
  pasta = await mkdtemp(join(tmpdir(), "planilhas-it-"));
  await gerarPlanilhasFicticias(pasta);
});

after(async () => {
  if (!opcoes.skip) {
    await pool.query("DELETE FROM empresa WHERE id = ANY($1::uuid[])", [empresas]);
    await rm(pasta, { recursive: true, force: true });
  }
  await pool.end();
});

test("importar: ensaio não grava, reprocessar não duplica e cada empresa só vê os seus dados", opcoes, async () => {
  const a = await novaEmpresa("Planilhas A");
  const b = await novaEmpresa("Planilhas B");

  const ensaio = await importar(pasta, a, true, app);
  assert.equal(ensaio.documentosNovos, 2);
  assert.equal(await contar(a, "planilha_linha"), 0);
  assert.equal(await contar(a, "documento"), 0);

  const primeira = await importar(pasta, a, false, app);
  assert.equal(primeira.documentosNovos, 2);
  assert.equal(primeira.obrasCriadas.length, 3);
  assert.deepEqual(primeira.erros, []);
  assert.equal(primeira.gravados.get("planilha_linha"), 100);
  assert.equal(primeira.gravados.get("controle_proposta"), 4);
  assert.equal(primeira.gravados.get("obra_indicador"), 28);
  assert.equal(primeira.gravados.get("centro_custo"), 3); // 4 lidos, 1 repetido pelo código
  assert.equal(primeira.semObra.get("controle_proposta"), 2);

  const segunda = await importar(pasta, a, false, app);
  assert.equal(segunda.documentosNovos, 0);
  assert.equal(segunda.obrasCriadas.length, 0);
  assert.deepEqual([...segunda.gravados.values()].filter((n) => n > 0), []);
  assert.equal(await contar(a, "planilha_linha"), 100);
  assert.equal(await contar(a, "obra"), 3);

  // Toda linha guarda a origem e nasce pendente.
  const origem = await naTransacaoDaEmpresa(app, a, true, async (db) =>
    (await db.query("SELECT count(*) FILTER (WHERE aba IS NULL OR linha IS NULL OR documento_id IS NULL OR status <> 'pendente') AS ruins FROM controle_proposta")).rows[0] as { ruins: string });
  assert.equal(origem.ruins, "0");

  // RLS: a outra empresa não enxerga nada e não existe para a empresa errada.
  assert.equal(await contar(b, "planilha_linha"), 0);
  assert.equal(await contar(b, "obra"), 0);
  await assert.rejects(importar(pasta, randomUUID(), true, app), /não existe/);
});

test("limite de tamanho: arquivo acima dele vira erro por arquivo, sem ser lido, e o comando sai com 1", opcoes, async () => {
  const empresa = await novaEmpresa("Planilhas limite");
  const resumo = await importar(pasta, empresa, true, app, 1);
  assert.equal(resumo.erros.length, resumo.arquivos);
  assert.ok(resumo.erros.every((e) => /^[^:]+\.xlsx: arquivo de \d+\.\d MB acima do limite de 0\.0 MB \(PLANILHAS_TAMANHO_MAX_MB\), não lido$/.test(e)), resumo.erros.join("\n"));
  assert.equal(resumo.documentosNovos, 0);

  const env = {
    DB_HOST: app.host, DB_PORT: String(app.port), DB_NAME: app.database, DB_APP_USER: app.user, DB_APP_PASSWORD: app.password,
    PLANILHAS_TAMANHO_MAX_MB: "0.000001",
  };
  assert.equal(await executar([pasta, "--empresa-id", empresa, "--ensaio"], env), 1);
});

test("lerLimiteBytes: padrão de 50 MB, configurável e validado", () => {
  assert.equal(LIMITE_PADRAO_MB, 50);
  assert.equal(lerLimiteBytes({}), 50 * 1024 * 1024);
  assert.equal(lerLimiteBytes({ PLANILHAS_TAMANHO_MAX_MB: "2" }), 2 * 1024 * 1024);
  assert.throws(() => lerLimiteBytes({ PLANILHAS_TAMANHO_MAX_MB: "0" }), /maior que zero/);
  assert.throws(() => lerLimiteBytes({ PLANILHAS_TAMANHO_MAX_MB: "abc" }), /maior que zero/);
});

test("popular: mesma semente do legado gera as mesmas contagens, e saldo é a soma dos movimentos", opcoes, async () => {
  const cliente = new Client(dono);
  await cliente.connect();
  try {
    await cliente.query("BEGIN");
    const { rows } = await cliente.query<{ id: string }>(
      "INSERT INTO empresa (nome, plano_id) SELECT 'Seed teste', id FROM plano ORDER BY criado_em LIMIT 1 RETURNING id",
    );
    const empresaId = (rows[0] as { id: string }).id;
    await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresaId]);
    const contagem = await popular(cliente, empresaId, new AleatorioPython(2026), new TextoFicticio(2026), null);
    // Contagens do legado (`app.popular_ficticio`) com a semente 2026.
    assert.deepEqual(Object.fromEntries(contagem), {
      cliente: 15, fornecedor: 12, cargo: 10, funcionario: 40, insumo: 40, insumo_fornecedor: 252, obra: 8,
      documento: 8, item_planilha: 205, campo_extraido: 16, obra_funcionario: 66, deposito: 4,
      estoque_movimento: 209, estoque_saldo: 60, orcamento_item_origem: 89, orcamento_item: 60, orcamento: 6,
      orcamento_referencia: 13,
    });
    const divergentes = await cliente.query(
      `SELECT s.deposito_id FROM estoque_saldo s
       LEFT JOIN (SELECT deposito_id, insumo_id, sum(quantidade) AS soma FROM estoque_movimento GROUP BY 1, 2) m
         ON m.deposito_id = s.deposito_id AND m.insumo_id = s.insumo_id
       WHERE s.quantidade <> COALESCE(m.soma, 0)`,
    );
    assert.equal(divergentes.rows.length, 0);
    const totais = await cliente.query<{ n: string; sem_total: string }>(
      "SELECT count(*) AS n, count(*) FILTER (WHERE total IS NULL) AS sem_total FROM orcamento WHERE empresa_id = $1 AND status = 'rascunho'",
      [empresaId],
    );
    assert.equal(totais.rows[0]?.n, "6");
    const pendentes = await cliente.query("SELECT 1 FROM item_planilha WHERE empresa_id = $1 AND status <> 'pendente'", [empresaId]);
    assert.equal(pendentes.rows.length, 0); // sem --simular-revisao, tudo nasce pendente
  } finally {
    await cliente.query("ROLLBACK");
    await cliente.end();
  }
});
