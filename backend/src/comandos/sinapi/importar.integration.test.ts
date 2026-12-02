import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Pool } from "pg";
import { LayoutInesperado } from "./erros";
import { importar, type ConfigBanco } from "./importar";
import type { Pedido } from "./layout";
import { abasFicticias, gravarPlanilhaFicticia } from "./planilha-ficticia";

// Integração real, com um PostgreSQL descartável (migrações aplicadas).
// TRACO_POSTGRES_HOST (+ _PORT, _USER, _PASSWORD, _DB) é o dono do banco; o papel de runtime vem de
// TRACO_POSTGRES_APP_USER / TRACO_POSTGRES_APP_PASSWORD (padrão traco_app / traco_app_local).
// Usa um mês de 1999 para não tocar em referência real importada no mesmo banco.
const host = process.env.TRACO_POSTGRES_HOST;
const opcoes = { skip: host ? false : "defina TRACO_POSTGRES_HOST para rodar contra um Postgres descartável" };

const dono: ConfigBanco = {
  host: host ?? "",
  port: Number(process.env.TRACO_POSTGRES_PORT ?? "5432"),
  database: process.env.TRACO_POSTGRES_DB ?? "traco",
  user: process.env.TRACO_POSTGRES_USER ?? "traco",
  password: process.env.TRACO_POSTGRES_PASSWORD ?? "traco_local",
};
const app: ConfigBanco = {
  ...dono,
  user: process.env.TRACO_POSTGRES_APP_USER ?? "traco_app",
  password: process.env.TRACO_POSTGRES_APP_PASSWORD ?? "traco_app_local",
};

const PEDIDO: Pedido = { uf: "MT", mes: "1999-01", regime: "nao_desonerado" };
const pool = new Pool(dono);
let pasta = "";

const apagar = () => pool.query("DELETE FROM sinapi_referencia WHERE uf = 'MT' AND mes = '1999-01-01'");

async function arquivo(nome: string, fator = 1, mes = "01/1999"): Promise<string> {
  const caminho = join(pasta, nome);
  await gravarPlanilhaFicticia(caminho, abasFicticias(mes, fator));
  return caminho;
}

async function estado() {
  const { rows } = await pool.query<{ referencias: string; preco_areia: string | null; preco_cimento: string | null; itens: string }>(`
    SELECT (SELECT count(*) FROM sinapi_referencia r WHERE r.uf = 'MT' AND r.mes = '1999-01-01' AND r.regime = 'nao_desonerado') AS referencias,
           (SELECT i.preco::text FROM sinapi_insumo i JOIN sinapi_referencia r ON r.id = i.referencia_id
             WHERE r.uf = 'MT' AND r.mes = '1999-01-01' AND r.regime = 'nao_desonerado' AND i.codigo = '1001') AS preco_areia,
           (SELECT i.preco::text FROM sinapi_insumo i JOIN sinapi_referencia r ON r.id = i.referencia_id
             WHERE r.uf = 'MT' AND r.mes = '1999-01-01' AND r.regime = 'nao_desonerado' AND i.codigo = '1002') AS preco_cimento,
           (SELECT count(*) FROM sinapi_composicao_item it JOIN sinapi_referencia r ON r.id = it.referencia_id
             WHERE r.uf = 'MT' AND r.mes = '1999-01-01' AND r.regime = 'nao_desonerado') AS itens
  `);
  return rows[0];
}

before(async () => {
  if (opcoes.skip) return;
  pasta = await mkdtemp(join(tmpdir(), "sinapi-it-"));
  await apagar();
});

after(async () => {
  if (!opcoes.skip) {
    await apagar();
    await rm(pasta, { recursive: true, force: true });
  }
  await pool.end();
});

test("importa, reimporta substituindo e não deixa rastro de importação que falhou", opcoes, async () => {
  const primeira = await importar(await arquivo("v1.xlsx"), PEDIDO, dono);
  assert.deepEqual(primeira, { substituiu: false, insumos: 3, composicoes: 2, itens: 5 });
  assert.deepEqual(await estado(), { referencias: "1", preco_areia: "100.5000", preco_cimento: null, itens: "5" });

  const segunda = await importar(await arquivo("v2.xlsx", 2), PEDIDO, dono);
  assert.equal(segunda.substituiu, true);
  assert.deepEqual(await estado(), { referencias: "1", preco_areia: "201.0000", preco_cimento: null, itens: "5" });

  await assert.rejects(importar(await arquivo("outro-mes.xlsx", 3, "02/1999"), PEDIDO, dono), LayoutInesperado);
  await assert.rejects(importar(await arquivo("v3.xlsx", 3), PEDIDO, app), (erro: { code?: string }) => erro.code === "42501");
  assert.deepEqual(await estado(), { referencias: "1", preco_areia: "201.0000", preco_cimento: null, itens: "5" });
});

test("composição filha e coeficiente vazio gravados como na planilha", opcoes, async () => {
  await importar(await arquivo("v1.xlsx"), PEDIDO, dono);
  const { rows } = await pool.query<{ composicao_codigo: string; ordem: number; insumo_codigo: string | null; composicao_filha_codigo: string | null; coeficiente: string | null }>(`
    SELECT it.composicao_codigo, it.ordem, it.insumo_codigo, it.composicao_filha_codigo, it.coeficiente::text AS coeficiente
    FROM sinapi_composicao_item it JOIN sinapi_referencia r ON r.id = it.referencia_id
    WHERE r.uf = 'MT' AND r.mes = '1999-01-01' AND r.regime = 'nao_desonerado'
    ORDER BY it.composicao_codigo, it.ordem
  `);
  assert.deepEqual(rows.map((r) => [r.composicao_codigo, r.ordem, r.insumo_codigo, r.composicao_filha_codigo, r.coeficiente]), [
    ["5001", 1, "1001", null, "1.0500000000"],
    ["5001", 2, "1002", null, "320.5000000000"],
    ["5001", 3, "1003", null, null],
    ["5002", 1, null, "5001", "0.0315000000"],
    ["5002", 2, "1003", null, "0.0000012500"],
  ]);
});
