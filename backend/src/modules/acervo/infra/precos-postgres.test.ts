import assert from "node:assert/strict";
import { test } from "node:test";
import type { PoolClient } from "pg";
import type { PlanoRevisao, PrecoAtual } from "../domain/preco";
import { PrecosTx } from "./precos-postgres";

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

const atual: PrecoAtual = {
  id: "7", status: "pendente", descricao: "Cimento", unidade: "saco", preco_unitario: "32.5000", centro_custo_codigo: "102",
};

test("listar filtra pela empresa nos dois ramos, contra o mesmo filtro da página", async () => {
  const { client, consultas } = clienteFalso([[{ total: 0 }], []]);
  await new PrecosTx(client, EMPRESA).listar({ busca: "  Aço  ", categoria: "material", limite: 20, deslocamento: 40 });
  assert.equal(consultas.length, 2);
  for (const { sql, valores } of consultas) {
    assert.equal(valores[0], EMPRESA);
    assert.equal(sql.match(/empresa_id = \$1/g)?.length, 2, "cada ramo da união filtra por empresa");
    assert.match(sql, /JOIN documento d ON d\.id = c\.documento_id AND d\.empresa_id = c\.empresa_id/);
    assert.match(sql, /JOIN fornecedor f ON f\.id = pf\.fornecedor_id AND f\.empresa_id = pf\.empresa_id/);
    assert.match(sql, /JOIN insumo i ON i\.id = pf\.insumo_id AND i\.empresa_id = pf\.empresa_id/);
  }
  assert.deepEqual(consultas[0].valores, [EMPRESA, "%aco%", "%aço%", "Aço", "material"]);
  assert.deepEqual(consultas[1].valores, [EMPRESA, "%aco%", "%aço%", "Aço", "material", 20, 40]);
  assert.match(consultas[1].sql, /ORDER BY t\.descricao, t\.fonte, t\.vigente_desde DESC NULLS LAST, t\.id NULLS LAST/);
});

test("consultarReferencias filtra por empresa e revisão, casa todas as palavras e corta no limite", async () => {
  const linha = (descricao: string) => ({
    descricao, unidade: "m3", preco_unitario: "10.0000", fonte: "planilha", fornecedor: null, vigente_desde: null, origem: "a.xlsx",
  });
  const { client, consultas } = clienteFalso([[linha("A"), linha("B"), linha("C")]]);
  const r = await new PrecosTx(client, EMPRESA).consultarReferencias({
    busca: "  Aço CA_50 ", unidade: " kg ", fornecedor: " Gerdau ", limite: 2,
  });
  assert.deepEqual(r.precos.map((p) => p.descricao), ["A", "B"]);
  assert.equal(r.truncado, true);
  const { sql, valores } = consultas[0];
  assert.equal(sql.match(/empresa_id = \$1/g)?.length, 2);
  assert.match(sql, /c\.status IN \('aprovado', 'corrigido'\)/);
  assert.deepEqual(valores, [EMPRESA, ["%aco%", "%ca\\_50%"], ["%aço%", "%ca\\_50%"], "kg", "%gerdau%", 3]);
});

test("consultarReferencias sem unidade nem fornecedor não filtra por eles", async () => {
  const { client, consultas } = clienteFalso([[]]);
  const r = await new PrecosTx(client, EMPRESA).consultarReferencias({ busca: "cimento", limite: 5 });
  assert.deepEqual(r, { precos: [], truncado: false });
  assert.deepEqual(consultas[0].valores, [EMPRESA, ["%cimento%"], ["%cimento%"], null, null, 6]);
});

test("listar sem busca nem categoria não filtra e busca em branco conta como ausente", async () => {
  const { client, consultas } = clienteFalso([[{ total: 0 }], []]);
  await new PrecosTx(client, EMPRESA).listar({ busca: "   ", categoria: "", limite: 100, deslocamento: 0 });
  assert.deepEqual(consultas[0].valores, [EMPRESA, null, null, null, null]);
});

test("listar devolve id inteiro, escalas do banco, null e origem só no preço da planilha", async () => {
  const { client } = clienteFalso([[{ total: 2 }], [
    { id: "9007199254740993", fonte: "planilha", categoria: "material", centro_custo_codigo: "102", descricao: "Cimento",
      unidade: "saco", preco_unitario: "32.5000", quantidade: "10.0000", fornecedor: null, vigente_desde: null,
      status: "pendente", documento_id: "5", nome_arquivo: "a.xlsx", aba: "Materiais", linha: 11 },
    { id: null, fonte: "fornecedor", categoria: "material", centro_custo_codigo: null, descricao: "Areia", unidade: "m3",
      preco_unitario: "60.0000", quantidade: null, fornecedor: "Fornecedor", vigente_desde: "2026-11-20", status: null,
      documento_id: null, nome_arquivo: null, aba: null, linha: null },
  ]]);
  const pagina = await new PrecosTx(client, EMPRESA).listar({ limite: 100, deslocamento: 0 });
  assert.equal(JSON.stringify(pagina), '{"total":2,"itens":['
    + '{"id":9007199254740993,"fonte":"planilha","categoria":"material","centro_custo_codigo":"102","descricao":"Cimento",'
    + '"unidade":"saco","preco_unitario":"32.5000","quantidade":"10.0000","fornecedor":null,"vigente_desde":null,'
    + '"status":"pendente","origem":{"documento_id":5,"nome_arquivo":"a.xlsx","aba":"Materiais","linha":11,"coluna":null},'
    + '"importacao":null},'
    + '{"id":null,"fonte":"fornecedor","categoria":"material","centro_custo_codigo":null,"descricao":"Areia","unidade":"m3",'
    + '"preco_unitario":"60.0000","quantidade":null,"fornecedor":"Fornecedor","vigente_desde":"2026-11-20","status":null,'
    + '"origem":null,"importacao":null}]}');
});

test("listar devolve a origem do lote no preço histórico importado por planilha", async () => {
  const { client } = clienteFalso([[{ total: 1 }], [
    { id: "8", fonte: "planilha", categoria: "mao_de_obra", centro_custo_codigo: null, descricao: "Pedreiro", unidade: "h",
      preco_unitario: "25.0000", quantidade: null, fornecedor: null, vigente_desde: null, status: "aprovado",
      documento_id: null, nome_arquivo: null, aba: "", linha: 4, lote_id: "0a1b2c3d-0000-4000-8000-000000000001",
      lote_arquivo: "precos.csv" },
  ]]);
  const pagina = await new PrecosTx(client, EMPRESA).listar({ limite: 100, deslocamento: 0 }) as { itens: object[] };
  assert.deepEqual(pagina.itens.map((item) => ({ ...item })), [{
    id: 8, fonte: "planilha", categoria: "mao_de_obra", centro_custo_codigo: null, descricao: "Pedreiro", unidade: "h",
    preco_unitario: "25.0000", quantidade: null, fornecedor: null, vigente_desde: null, status: "aprovado", origem: null,
    importacao: { lote_id: "0a1b2c3d-0000-4000-8000-000000000001", nome_arquivo: "precos.csv", aba: null, linha: 4 },
  }]);
});

test("detalhar filtra por empresa em todas as consultas e devolve undefined sem o preço", async () => {
  const vazio = clienteFalso([[]]);
  assert.equal(await new PrecosTx(vazio.client, EMPRESA).detalhar("7"), undefined);
  assert.equal(vazio.consultas.length, 1);

  const { client, consultas } = clienteFalso([
    [{ id: "7", fonte: "planilha", descricao: "Cimento", documento_id: "5", nome_arquivo: "a.xlsx", aba: "Materiais",
      linha: 11, revisado_por: null, revisado_em: null }],
    [{ acao: "alterar", dados_antes: { status: "pendente" },
      dados_depois: { revisao: "aprovar", justificativa: null, status: "aprovado" },
      em: "2026-11-30T12:00:00Z", usuario: "ana@example.test" }],
    [{ valores: '["102", "Cimento", 32.50]' }],
    [{ valores: '["Centro de Custo", "Descrição", "Preço"]' }],
  ]);
  const detalhe = await new PrecosTx(client, EMPRESA).detalhar("7") as
    { revisoes: object[]; linha_planilha: object[]; origem: object };
  assert.equal(consultas.length, 4);
  for (const { sql, valores } of consultas) {
    assert.match(sql, /empresa_id = \$1/);
    assert.equal(valores[0], EMPRESA);
  }
  assert.deepEqual(detalhe.revisoes, [{
    acao: "aprovar", usuario: "ana@example.test", em: "2026-11-30T12:00:00Z", justificativa: null,
    antes: { status: "pendente" }, depois: { status: "aprovado" },
  }]);
  assert.equal(JSON.stringify(detalhe.linha_planilha),
    '[{"coluna":1,"cabecalho":"Centro de Custo","valor":"102"},'
    + '{"coluna":2,"cabecalho":"Descrição","valor":"Cimento"},{"coluna":3,"cabecalho":"Preço","valor":32.5}]');
  assert.deepEqual(detalhe.origem, { documento_id: 5, nome_arquivo: "a.xlsx", aba: "Materiais", linha: 11, coluna: null });
});

test("detalhar sem linha de origem na planilha devolve lista vazia sem buscar o cabeçalho", async () => {
  const { client, consultas } = clienteFalso([
    [{ id: "7", documento_id: "5", nome_arquivo: "a.xlsx", aba: "Materiais", linha: 11 }], [], [],
  ]);
  const detalhe = await new PrecosTx(client, EMPRESA).detalhar("7") as { linha_planilha: object[] };
  assert.deepEqual(detalhe.linha_planilha, []);
  assert.equal(consultas.length, 3);
});

test("bloquear usa FOR UPDATE e filtra por empresa", async () => {
  const { client, consultas } = clienteFalso([[atual]]);
  assert.deepEqual(await new PrecosTx(client, EMPRESA).bloquear("7"), atual);
  assert.match(consultas[0].sql, /empresa_id = \$1 AND id = \$2 FOR UPDATE/);
  assert.deepEqual(consultas[0].valores, [EMPRESA, "7"]);
});

function plano(mudancas: PlanoRevisao["mudancas"], acao: PlanoRevisao["acao"] = "corrigir"): PlanoRevisao {
  return {
    acao, justificativa: "Conferido", status: acao === "corrigir" ? "corrigido" : "aprovado", mudancas,
    antes: { status: "pendente" }, depois: { revisao: acao, justificativa: "Conferido", status: "corrigido", ...mudancas },
  };
}

test("aplicar altera só os campos mudados, renormaliza a descrição e marca atualizado_em", async () => {
  const { client, consultas } = clienteFalso([[], []]);
  await new PrecosTx(client, EMPRESA).aplicar(atual, plano({ descricao: "Açúcar  Refinado", preco_unitario: "8.125" }), "usuario-1");
  const [alteracao, auditoria] = consultas;
  assert.match(alteracao.sql, /SET status = \$3, revisado_por = \$4, revisado_em = clock_timestamp\(\), atualizado_em = clock_timestamp\(\)/);
  assert.match(alteracao.sql, /descricao = \$5, preco_unitario = \$6::numeric, descricao_normalizada = \$7/);
  assert.match(alteracao.sql, /WHERE empresa_id = \$1 AND id = \$2/);
  assert.deepEqual(alteracao.valores, [EMPRESA, "7", "corrigido", "usuario-1", "Açúcar  Refinado", "8.125", "acucar refinado"]);
  assert.match(auditoria.sql, /INSERT INTO log_auditoria/);
  assert.deepEqual(auditoria.valores.slice(0, 3), [EMPRESA, "usuario-1", "7"]);
  assert.deepEqual(JSON.parse(auditoria.valores[3] as string), { status: "pendente" });
  assert.deepEqual(JSON.parse(auditoria.valores[4] as string), {
    revisao: "corrigir", justificativa: "Conferido", status: "corrigido", descricao: "Açúcar  Refinado", preco_unitario: "8.125",
  });
});

test("aplicar aprovação não toca nos campos do preço e valores do usuário nunca entram no SQL", async () => {
  const { client, consultas } = clienteFalso([[], []]);
  await new PrecosTx(client, EMPRESA).aplicar(atual, plano({ unidade: "'; DROP TABLE x; --" }, "aprovar"), "usuario-1");
  assert.doesNotMatch(consultas[0].sql, /DROP TABLE/);
  assert.doesNotMatch(consultas[0].sql, /descricao_normalizada/);
  assert.match(consultas[0].sql, /unidade = \$5/);
  const { client: outro, consultas: aprovacao } = clienteFalso([[], []]);
  await new PrecosTx(outro, EMPRESA).aplicar(atual, plano({}, "aprovar"), "usuario-1");
  assert.deepEqual(aprovacao[0].valores, [EMPRESA, "7", "aprovado", "usuario-1"]);
});
