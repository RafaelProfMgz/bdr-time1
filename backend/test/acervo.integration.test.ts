import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Pool } from "pg";

const base = process.env.TRACO_INTEGRATION_URL;
const auth = process.env.TRACO_EMULATOR_URL;
const run = randomUUID();
const senhaEmulador = `Emu-${run}`;
const banco = new Pool({
  host: process.env.TRACO_POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.TRACO_POSTGRES_PORT ?? "5432"),
  database: "traco",
  user: "traco",
  password: "traco_local",
});

type Empresa = { id: string };
type Fixture = { armazem: string; obra: number; orcamento: string };

async function tokenFirebase(email: string) {
  const response = await fetch(`${auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: senhaEmulador, returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  return { Authorization: `Bearer ${(await response.json()).idToken}` };
}

async function api<T = unknown>(path: string, status: number, headers: Record<string, string> = {}, body?: object) {
  const response = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: { ...headers, ...(body && { "Content-Type": "application/json" }) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  assert.equal(response.status, status, `${path}: ${JSON.stringify(result)}`);
  return result as T;
}

async function criarEmpresa(headers: Record<string, string>, nome: string) {
  return api<Empresa>("/empresas", 201, headers, { nome });
}

async function criarFixture(empresa: string, sufixo: string): Promise<Fixture> {
  const documento = await banco.query<{ id: number }>(`
    INSERT INTO documento (empresa_id, obra_id, nome_arquivo, s3_key, sha256, status)
    VALUES ($1, NULL, $2, $3, $4, 'concluido')
    RETURNING id
  `, [empresa, `Documento ${sufixo}.xlsx`, `fixture/${run}/${sufixo}.xlsx`, `${run.replaceAll("-", "").slice(0, 32)}${sufixo.padEnd(32, "0")}`]);
  const obra = await banco.query<{ id: number }>(`
    INSERT INTO obra (empresa_id, nome, tipologia, cidade, uf, ano)
    VALUES ($1, $2, 'Galpão', 'Cidade Fictícia', 'MG', 2026)
    RETURNING id
  `, [empresa, `Obra ${sufixo}`]);
  await banco.query("UPDATE documento SET obra_id = $1 WHERE id = $2", [obra.rows[0].id, documento.rows[0].id]);
  const armazem = await banco.query<{ id: string }>(`
    INSERT INTO armazem_graneleiro (empresa_id, obra_id, obra_referencia, documento_id, aba, linha, status)
    VALUES ($1, $2, $3, $4, 'Armazéns', 1, 'aprovado')
    RETURNING id::text AS id
  `, [empresa, obra.rows[0].id, `Armazém ${sufixo}`, documento.rows[0].id]);
  await banco.query(`
    INSERT INTO controle_proposta (empresa_id, obra_id, descricao, documento_id, aba, linha, status)
    VALUES ($1, $2, $3, $4, 'Propostas', 2, 'aprovado')
  `, [empresa, obra.rows[0].id, `Proposta ${sufixo}`, documento.rows[0].id]);
  await banco.query(`
    INSERT INTO quantitativo_servico
      (empresa_id, obra_id, descricao, descricao_normalizada, documento_id, aba, linha, status)
    VALUES ($1, $2, $3, $3, $4, 'Quantitativos', 3, 'aprovado')
  `, [empresa, obra.rows[0].id, `Quantitativo ${sufixo}`, documento.rows[0].id]);
  await banco.query(`
    INSERT INTO orcamento_planilha_item
      (empresa_id, obra_id, fonte, descricao, descricao_normalizada, documento_id, aba, linha, status)
    VALUES ($1, $2, 'orcamento', $3, $3, $4, 'Orçamento', 4, 'aprovado')
  `, [empresa, obra.rows[0].id, `Planilha ${sufixo}`, documento.rows[0].id]);
  const orcamento = await banco.query<{ id: string }>(`
    INSERT INTO orcamento (empresa_id, codigo, titulo, obra_id)
    VALUES ($1, $2, $3, $4)
    RETURNING id::text AS id
  `, [empresa, `ORC-${sufixo}`, `Orçamento ${sufixo}`, obra.rows[0].id]);
  return { armazem: armazem.rows[0].id, obra: obra.rows[0].id, orcamento: orcamento.rows[0].id };
}

function contem(json: unknown, marcador: string) {
  return JSON.stringify(json).includes(marcador);
}

test("acervo usa apenas a empresa ativa, inclusive ao reutilizar conexões", { skip: !base || !auth }, async (t) => {
  assert.match(base!, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  assert.match(auth!, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  t.after(() => banco.end());

  const adminA = await tokenFirebase(`acervo-a-${run}@example.test`);
  const adminB = await tokenFirebase(`acervo-b-${run}@example.test`);
  const empresaA = await criarEmpresa(adminA, `Empresa Acervo A ${run}`);
  const empresaB = await criarEmpresa(adminB, `Empresa Acervo B ${run}`);
  const fixtureA = await criarFixture(empresaA.id, "A");
  const fixtureB = await criarFixture(empresaB.id, "B");
  const cabecalhosA = { ...adminA, "X-Empresa-Id": empresaA.id };
  const cabecalhosB = { ...adminB, "X-Empresa-Id": empresaB.id };

  const listas: Array<[string, (resposta: unknown) => unknown]> = [
    ["/obras", (resposta) => resposta],
    ["/referencias", (resposta) => resposta],
    ["/armazens", (resposta) => resposta],
    ["/orcamentos", (resposta) => (resposta as { orcamentos: unknown }).orcamentos],
    ["/propostas", (resposta) => resposta],
  ];
  for (const [rota, extrair] of listas) {
    const listaA = extrair(await api(rota, 200, cabecalhosA));
    const listaB = extrair(await api(rota, 200, cabecalhosB));
    assert.equal(contem(listaA, " B"), false, `${rota} expôs a empresa B para A`);
    assert.equal(contem(listaB, " A"), false, `${rota} expôs a empresa A para B`);
  }

  const detalhes: Array<[string, string, string]> = [
    [`/obras/${fixtureA.obra}`, `/obras/${fixtureB.obra}`, "Obra A"],
    [`/referencias/${fixtureA.obra}`, `/referencias/${fixtureB.obra}`, "Obra A"],
    [`/armazens/${fixtureA.armazem}`, `/armazens/${fixtureB.armazem}`, "Armazém A"],
    [`/obras/${fixtureA.obra}/historico`, `/obras/${fixtureB.obra}/historico`, String(fixtureA.obra)],
    [`/obras/${fixtureA.obra}/propostas`, `/obras/${fixtureB.obra}/propostas`, "Proposta A"],
    [`/obras/${fixtureA.obra}/quantitativos`, `/obras/${fixtureB.obra}/quantitativos`, "Quantitativo A"],
    [`/obras/${fixtureA.obra}/orcamento`, `/obras/${fixtureB.obra}/orcamento`, "Planilha A"],
    [`/orcamentos/${fixtureA.orcamento}`, `/orcamentos/${fixtureB.orcamento}`, "Orçamento A"],
  ];
  for (const [rotaA, rotaB, marcador] of detalhes) {
    assert.equal(contem(await api(rotaA, 200, cabecalhosA), marcador), true, `${rotaA} não retornou fixture A`);
    await api(rotaB, 404, cabecalhosA);
  }

  assert.deepEqual(await api("/obras", 403, { ...adminA, "X-Empresa-Id": empresaB.id }), {
    detail: "Você não tem acesso a esta empresa",
  });
});
