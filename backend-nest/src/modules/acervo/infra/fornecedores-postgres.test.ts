import assert from "node:assert/strict";
import { test } from "node:test";
import type { PoolClient } from "pg";
import { FornecedoresTx } from "./fornecedores-postgres";

const EMPRESA = "00000000-0000-4000-8000-000000000001";

function clienteFalso(respostas: unknown[][]) {
  const consultas: { sql: string; valores: unknown[] }[] = [];
  const client = {
    query: async (sql: string, valores: unknown[] = []) => {
      consultas.push({ sql, valores });
      const rows = respostas.shift() ?? [];
      return { rows, rowCount: rows.length };
    },
  } as unknown as PoolClient;
  return { client, consultas };
}

test("listar filtra a empresa no fornecedor e nas contagens, em ordem estável", async () => {
  const { client, consultas } = clienteFalso([[{ id: "f" }]]);
  assert.deepEqual(await new FornecedoresTx(client, EMPRESA).listar(), [{ id: "f" }]);
  const { sql, valores } = consultas[0];
  assert.deepEqual(valores, [EMPRESA]);
  assert.match(sql, /WHERE f\.empresa_id = \$1 ORDER BY f\.razao_social, f\.id/);
  assert.match(sql, /pf\.empresa_id = f\.empresa_id AND pf\.fornecedor_id = f\.id/);
  assert.match(sql, /v\.empresa_id = f\.empresa_id AND v\.fornecedor_id = f\.id/);
});

test("detalhar mascara o preço sem preco:ver e filtra a empresa nos dois ramos", async () => {
  const { client, consultas } = clienteFalso([
    [{ id: "f", razao_social: "Aço", contato: "c", email: "e", telefone: "t", n_insumos: 1, n_arquivos: 0 }],
    [{ insumo_id: "i", preco: null }],
  ]);
  const detalhe = await new FornecedoresTx(client, EMPRESA).detalhar("f", false) as
    { pode_ver_precos: boolean; precos: object[]; contato: string };
  assert.deepEqual(consultas.map(({ valores }) => valores), [[EMPRESA, "f"], [EMPRESA, "f", false]]);
  assert.match(consultas[0].sql, /f\.empresa_id = \$1 AND f\.id = \$2/);
  assert.match(consultas[1].sql, /CASE WHEN \$3 THEN pf\.preco END/);
  assert.match(consultas[1].sql, /pf\.empresa_id = \$1 AND pf\.fornecedor_id = \$2/);
  assert.match(consultas[1].sql, /i\.empresa_id = pf\.empresa_id/);
  assert.equal(detalhe.pode_ver_precos, false);
  assert.equal(detalhe.contato, "c");
  assert.deepEqual(detalhe.precos, [{ insumo_id: "i", preco: null }]);
});

test("detalhar fornecedor ausente não consulta os preços", async () => {
  const { client, consultas } = clienteFalso([[]]);
  assert.equal(await new FornecedoresTx(client, EMPRESA).detalhar("f", true), undefined);
  assert.equal(consultas.length, 1);
});

test("criar insere com ON CONFLICT no índice parcial e audita só quando inseriu", async () => {
  const duplicado = clienteFalso([[]]);
  assert.equal(await new FornecedoresTx(duplicado.client, EMPRESA)
    .criar({ razao_social: "Aço" }, "11222333000181", "usuario-1"), undefined);
  assert.equal(duplicado.consultas.length, 1);
  assert.match(duplicado.consultas[0].sql, /ON CONFLICT \(empresa_id, cnpj\) WHERE cnpj IS NOT NULL DO NOTHING/);

  const { client, consultas } = clienteFalso([[{ id: "novo" }], []]);
  const criado = await new FornecedoresTx(client, EMPRESA).criar(
    { razao_social: "Aço", cnpj: "11.222.333/0001-81", uf: "MG", contato: "" }, "11222333000181", "usuario-1");
  assert.deepEqual(criado, { id: "novo" });
  assert.deepEqual(consultas[0].valores, [EMPRESA, "Aço", null, "11222333000181", "", null, null, null, "MG"]);
  assert.match(consultas[1].sql, /INSERT INTO log_auditoria/);
  assert.deepEqual(consultas[1].valores.slice(0, 3), [EMPRESA, "usuario-1", "novo"]);
  assert.deepEqual(JSON.parse(consultas[1].valores[3] as string),
    { razao_social: "Aço", uf: "MG", contato: "", cnpj: "11222333000181" });
});
