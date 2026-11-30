import assert from "node:assert/strict";
import { test } from "node:test";
import type { PoolClient } from "pg";
import { HistoricoPostgres } from "./historico-postgres";
import { comIdInteiro, inteiroJson, inteiroJsonLiteral } from "./inteiro-json";

const BIGINT_MAXIMO = "9223372036854775807";
const ACIMA_DO_SEGURO = "9007199254740993";

test("inteiroJson serializa como inteiro JSON, inclusive acima de 2^53", () => {
  assert.equal(JSON.stringify({ id: inteiroJson("7") }), '{"id":7}');
  assert.equal(JSON.stringify({ id: inteiroJson("9007199254740991") }), '{"id":9007199254740991}');
  assert.equal(JSON.stringify({ id: inteiroJson(ACIMA_DO_SEGURO) }), `{"id":${ACIMA_DO_SEGURO}}`);
  assert.equal(JSON.stringify({ id: inteiroJson(BIGINT_MAXIMO) }), `{"id":${BIGINT_MAXIMO}}`);
  assert.equal(JSON.stringify({ id: inteiroJson("-3") }), '{"id":-3}');
});

test("inteiroJsonLiteral preserva o literal exato depois de clonar o documento", () => {
  const documento = { schema: { maximum: inteiroJsonLiteral(BIGINT_MAXIMO) } };
  assert.equal(JSON.stringify(documento), `{"schema":{"maximum":${BIGINT_MAXIMO}}}`);
  assert.throws(() => inteiroJsonLiteral("1.5"), /Inteiro inválido/);
});

test("inteiroJson recusa texto que não é inteiro", () => {
  for (const texto of ["1.0", "1e3", "", "abc", "NaN"]) assert.throws(() => inteiroJson(texto), /Inteiro inválido/, texto);
});

test("comIdInteiro mantém o id na primeira posição e preserva os demais campos", () => {
  assert.equal(JSON.stringify(comIdInteiro({ id: "12", nome: "A", valor: null })), '{"id":12,"nome":"A","valor":null}');
});

type Consulta = { sql: string; valores: unknown[] };

function clienteFalso(respostas: unknown[][]) {
  const consultas: Consulta[] = [];
  const client = {
    query: async (sql: string, valores: unknown[] = []) => {
      consultas.push({ sql, valores });
      const rows = respostas.shift() ?? [];
      return { rows, rowCount: rows.length };
    },
  } as unknown as PoolClient;
  return { client, consultas };
}

const origem = { documento_id: 3, nome_arquivo: "a.xlsx", aba: "Armazéns", linha: 1, coluna: null };
const EMPRESA = "00000000-0000-4000-8000-000000000001";

test("armazens devolve id inteiro sem passar por ponto flutuante", async () => {
  const { client, consultas } = clienteFalso([[
    { id: "5", obra_id: 1, origem },
    { id: ACIMA_DO_SEGURO, obra_id: 1, origem },
  ]]);
  const rows = await new HistoricoPostgres(client, EMPRESA, true).armazens();
  assert.equal(JSON.stringify(rows.map(({ id }) => id)), `[5,${ACIMA_DO_SEGURO}]`);
  assert.doesNotMatch(consultas[0].sql, /double precision|float/i);
  assert.match(consultas[0].sql, /r\.id::text AS id/);
});

test("armazem busca os parâmetros com o documento de origem e mantém o id inteiro", async () => {
  const { client } = clienteFalso([[{ id: "9", origem }], [{ grupo: "g", indicador: "i" }]]);
  const armazem = await new HistoricoPostgres(client, EMPRESA, true).armazem("9");
  assert.equal(JSON.stringify({ id: armazem.id }), '{"id":9}');
  assert.deepEqual(armazem.parametros, [{ grupo: "g", indicador: "i" }]);
});

test("propostas da obra devolve id inteiro", async () => {
  const { client, consultas } = clienteFalso([[{ obra: 1 }], [{ id: "41", ano: 2026 }, { id: BIGINT_MAXIMO, ano: 2025 }]]);
  const rows = await new HistoricoPostgres(client, EMPRESA, false).propostas(1);
  assert.equal(JSON.stringify(rows.map(({ id }) => id)), `[41,${BIGINT_MAXIMO}]`);
  assert.doesNotMatch(consultas[1].sql, /double precision/i);
});

for (const tipo of ["quantitativos", "planilha"] as const) {
  test(`${tipo} devolve id inteiro nos itens`, async () => {
    const { client, consultas } = clienteFalso([[{ obra: 1 }], [{ total: 2 }], [{ id: "1" }, { id: ACIMA_DO_SEGURO }]]);
    const { itens, total } = await new HistoricoPostgres(client, EMPRESA, true)
      .pagina({ tipo, id: 1, limite: 100, deslocamento: 0 }) as { itens: { id: number }[]; total: number };
    assert.equal(total, 2);
    assert.equal(JSON.stringify(itens.map(({ id }) => id)), `[1,${ACIMA_DO_SEGURO}]`);
    assert.doesNotMatch(consultas[2].sql, /double precision/i);
  });
}
