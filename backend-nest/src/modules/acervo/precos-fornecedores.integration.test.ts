import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Pool } from "pg";

const base = process.env.TRACO_INTEGRATION_URL;
const auth = process.env.TRACO_EMULATOR_URL;
const run = randomUUID();
const banco = new Pool({
  host: process.env.TRACO_POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.TRACO_POSTGRES_PORT ?? "5432"),
  database: "traco",
  user: "traco",
  password: "traco_local",
});

type Cabecalhos = Record<string, string>;

async function token(email: string) {
  const response = await fetch(`${auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: `Emu-${run}`, returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  return { Authorization: `Bearer ${(await response.json()).idToken}` };
}

async function api<T = unknown>(metodo: string, caminho: string, status: number, headers: Cabecalhos, body?: object) {
  const response = await fetch(`${base}${caminho}`, {
    method: metodo, headers: { ...headers, ...(body && { "Content-Type": "application/json" }) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
  });
  const texto = await response.text();
  assert.equal(response.status, status, `${metodo} ${caminho}: ${texto}`);
  return JSON.parse(texto) as T;
}

async function empresa(nome: string) {
  const admin = await token(`${nome}-${run}@example.test`);
  const { id } = await api<{ id: string }>("POST", "/empresas", 201, admin, { nome: `${nome} ${run}` });
  return { id, h: { ...admin, "X-Empresa-Id": id } };
}

async function semear(empresaId: string, sufixo: string) {
  const documento = (await banco.query<{ id: number }>(`
    INSERT INTO documento (empresa_id, nome_arquivo, s3_key, sha256, status)
    VALUES ($1, $2, $3, $4, 'concluido') RETURNING id
  `, [empresaId, `Preços ${sufixo}.xlsx`, `fixture/${run}/${sufixo}`, `${run.replaceAll("-", "")}${sufixo.padEnd(32, "0")}`])).rows[0].id;
  const preco = (await banco.query<{ id: string }>(`
    INSERT INTO custo_insumo_referencia
      (empresa_id, categoria, centro_custo_codigo, descricao, descricao_normalizada, unidade, preco_unitario, documento_id, aba, linha)
    VALUES ($1, 'material', '102', $2, $3, 'saco', 32.5, $4, 'Materiais', 11) RETURNING id::text AS id
  `, [empresaId, `Cimento ${sufixo}`, `cimento ${sufixo.toLowerCase()}`, documento])).rows[0].id;
  await banco.query(`
    INSERT INTO planilha_linha (empresa_id, documento_id, aba, linha, valores) VALUES
      ($1, $2, 'Materiais', 5, '["Centro de Custo", "Descrição", "Preço"]'),
      ($1, $2, 'Materiais', 11, '["102", "Cimento", 32.50, 150.0]')
  `, [empresaId, documento]);
  const insumo = (await banco.query<{ id: string }>(`
    INSERT INTO insumo (empresa_id, descricao, unidade, categoria) VALUES ($1, $2, 'm3', 'material') RETURNING id
  `, [empresaId, `Areia ${sufixo}`])).rows[0].id;
  const fornecedor = (await banco.query<{ id: string }>(`
    INSERT INTO fornecedor (empresa_id, razao_social, cnpj) VALUES ($1, $2, '11222333000181') RETURNING id
  `, [empresaId, `Fornecedor ${sufixo}`])).rows[0].id;
  await banco.query(`
    INSERT INTO insumo_fornecedor (empresa_id, insumo_id, fornecedor_id, preco, vigente_desde)
    VALUES ($1, $2, $3, 55.5, '2026-11-01')
  `, [empresaId, insumo, fornecedor]);
  return { preco, fornecedor };
}

test("preços e fornecedores respeitam a empresa ativa, a idempotência e a concorrência",
  { skip: !base || !auth }, async (t) => {
    assert.match(base!, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
    t.after(() => banco.end());
    const a = await empresa("precos-a");
    const b = await empresa("precos-b");
    const dadosA = await semear(a.id, "A");
    const dadosB = await semear(b.id, "B");

    const paginaA = await api<{ total: number; itens: { descricao: string; preco_unitario: string | null }[] }>("GET", "/precos", 200, a.h);
    assert.equal(paginaA.total, 2);
    assert.deepEqual(paginaA.itens.map(({ descricao }) => descricao), ["Areia A", "Cimento A"]);
    assert.deepEqual(paginaA.itens.map(({ preco_unitario }) => preco_unitario), ["55.5000", "32.5000"]);
    assert.equal(JSON.stringify(paginaA).includes(" B"), false);

    await api("GET", `/precos/${dadosB.preco}`, 404, a.h);
    await api("POST", `/precos/${dadosB.preco}/revisao`, 404, a.h, { acao: "aprovar" });
    await api("GET", `/fornecedores/${dadosB.fornecedor}`, 404, a.h);
    assert.equal(JSON.stringify(await api("GET", "/fornecedores", 200, a.h)).includes("Fornecedor B"), false);

    const detalhe = await api<{ linha_planilha: object[]; origem: { documento_id: number } }>("GET", `/precos/${dadosA.preco}`, 200, a.h);
    assert.equal(detalhe.origem.documento_id > 0, true);
    assert.deepEqual(detalhe.linha_planilha.map((celula) => (celula as { cabecalho: string }).cabecalho),
      ["Centro de Custo", "Descrição", "Preço", null]);

    const revisar = (corpo: object) => api<{ status: string; revisoes: unknown[]; preco_unitario: string }>(
      "POST", `/precos/${dadosA.preco}/revisao`, 200, a.h, corpo);
    assert.equal((await revisar({ acao: "aprovar" })).status, "aprovado");
    assert.equal((await revisar({ acao: "aprovar" })).status, "aprovado");
    const corrigido = await revisar({ acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: "8.125" } });
    assert.equal(corrigido.preco_unitario, "8.125");
    assert.equal(corrigido.revisoes.length, 3);
    const lido = await api<{ preco_unitario: string }>("GET", `/precos/${dadosA.preco}`, 200, a.h);
    assert.equal(lido.preco_unitario, "8.1250");

    await api("POST", `/precos/${dadosA.preco}/revisao`, 422, a.h,
      { acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: 8.125 } });
    const reindexar = await banco.query("SELECT atualizado_em > criado_em AS mudou FROM custo_insumo_referencia WHERE id = $1", [dadosA.preco]);
    assert.equal(reindexar.rows[0].mudou, true);

    const longo = await revisar({ acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: "12.345678" } });
    assert.equal(longo.preco_unitario, "12.345678");
    const cientifico = await revisar({ acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: "1e3" } });
    assert.equal(cientifico.preco_unitario, "1E+3");
    const auditados = (await api<{ revisoes: { depois: { preco_unitario?: string } }[] }>("GET", `/precos/${dadosA.preco}`, 200, a.h))
      .revisoes.slice(0, 2).map(({ depois }) => depois.preco_unitario);
    assert.deepEqual(auditados, ["1E+3", "12.345678"]);
    assert.equal((await banco.query("SELECT preco_unitario::text AS p FROM custo_insumo_referencia WHERE id = $1", [dadosA.preco])).rows[0].p, "1000.0000");
    await api("POST", `/precos/${dadosA.preco}/revisao`, 422, a.h,
      { acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: "1000.00" } });

    const concorrentes = await Promise.all(Array.from({ length: 8 }, (_, i) => api<{ preco_unitario: string }>(
      "POST", `/precos/${dadosA.preco}/revisao`, 200, a.h,
      { acao: "corrigir", justificativa: "Concorrente", correcao: { preco_unitario: String(100 + i) } })));
    assert.equal(concorrentes.length, 8);
    const final = await api<{ revisoes: { antes: { preco_unitario?: string }; depois: { preco_unitario?: string } }[] }>(
      "GET", `/precos/${dadosA.preco}`, 200, a.h);
    const cadeia = final.revisoes.slice(0, 8);
    for (let i = 0; i < cadeia.length - 1; i++) {
      assert.equal(Number(cadeia[i].antes.preco_unitario), Number(cadeia[i + 1].depois.preco_unitario), "cada revisão parte do valor da anterior");
    }

    const novo = { razao_social: "Novo Fornecedor", cnpj: "11.444.777/0001-61", uf: "MG" };
    const resultados = await Promise.all(Array.from({ length: 6 }, () => fetch(`${base}/fornecedores`, {
      method: "POST", headers: { ...a.h, "Content-Type": "application/json" }, body: JSON.stringify(novo),
    }).then((resposta) => resposta.status)));
    assert.deepEqual([...resultados].sort(), [201, 409, 409, 409, 409, 409]);
    await api("POST", "/fornecedores", 201, b.h, novo);
    await api("POST", "/fornecedores", 409, a.h, { razao_social: "Outro", cnpj: "11222333000181" });
    await api("POST", "/fornecedores", 422, a.h, { razao_social: "Outro", cnpj: "11222333000182" });

    const fornecedor = await api<{ n_insumos: number; precos: { preco: string }[]; pode_ver_precos: boolean }>(
      "GET", `/fornecedores/${dadosA.fornecedor}`, 200, a.h);
    assert.deepEqual([fornecedor.n_insumos, fornecedor.precos[0].preco, fornecedor.pode_ver_precos], [1, "55.5000", true]);
  });
