import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { Pool } from "pg";
import { readConfig } from "../../../infra/config/config";
import { PostgresService } from "../../../infra/database/postgres.service";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import { BuscaService } from "../application/busca.service";
import { MeiliFalso } from "../application/dobles";
import { chaveHistorico, type Acesso, type ReferenciaHistorico } from "../domain/busca";
import { BuscaPostgres } from "./busca-postgres";

// Integração com o PostgreSQL do Compose (migrações aplicadas): o dono semeia, o papel de runtime (sem BYPASSRLS) consulta.
// Pool: o padrão da aplicação, ou `DB_POOL_MAX=1` para forçar a reutilização da mesma conexão entre empresas.
const host = process.env.TRACO_POSTGRES_HOST ?? (process.env.TRACO_INTEGRATION_URL ? "127.0.0.1" : undefined);
const opcoes = { skip: host ? false : "defina TRACO_POSTGRES_HOST (ou TRACO_INTEGRATION_URL) para rodar contra o PostgreSQL do Compose" };
const porta = process.env.TRACO_POSTGRES_PORT ?? "5432";
const MAXIMO = "9223372036854775807";
const run = randomUUID().replaceAll("-", "");

const dono = new Pool({
  host, port: Number(porta), database: process.env.TRACO_POSTGRES_DB ?? "traco",
  user: process.env.TRACO_POSTGRES_USER ?? "traco", password: process.env.TRACO_POSTGRES_PASSWORD ?? "traco_local",
});

const config = host ? readConfig({
  APP_ENV: "local", FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099",
  DB_HOST: host, DB_PORT: porta, DB_NAME: process.env.TRACO_POSTGRES_DB ?? "traco",
  DB_USER: process.env.TRACO_POSTGRES_USER ?? "traco",
  DB_APP_USER: process.env.TRACO_POSTGRES_APP_USER ?? "traco_app",
  DB_APP_PASSWORD: process.env.TRACO_POSTGRES_APP_PASSWORD ?? "traco_app_local",
  ...(process.env.DB_POOL_MAX && { DB_POOL_MAX: process.env.DB_POOL_MAX }),
}) : undefined;

type Lado = {
  empresa: string; ator: Ator; obra: number; documento: number;
  itemAprovado: string; itemPendente: string; itemMaximo: string; texto: string; orcamento: string;
  fornecedor: string; insumo: string;
};

const lados = {} as Record<"A" | "B", Lado>;
let postgres: PostgresService;
let busca: BuscaPostgres;

async function um<T = { id: string }>(sql: string, parametros: unknown[]) {
  return (await dono.query(sql, parametros)).rows[0] as T;
}

async function semear(nome: "A" | "B", grupo: "admin" | "engenheiro"): Promise<Lado> {
  const empresa = (await um<{ id: string }>(
    "INSERT INTO empresa (nome, plano_id) SELECT $1, id FROM plano WHERE codigo = 'free' RETURNING id", [`Busca ${nome} ${run}`])).id;
  const usuario = await um<{ id: string }>(
    "INSERT INTO usuario (firebase_uid, email) VALUES ($1, $2) RETURNING id", [`busca-${nome}-${run}`, `busca-${nome}-${run}@example.test`]);
  await dono.query(
    "INSERT INTO membro (empresa_id, usuario_id, grupo_id) SELECT $1, $2, id FROM grupo WHERE codigo = $3 AND empresa_id IS NULL",
    [empresa, usuario.id, grupo]);
  const obra = (await um<{ id: number }>(
    "INSERT INTO obra (empresa_id, nome, tipologia) VALUES ($1, $2, 'Galpão') RETURNING id", [empresa, `Obra ${nome}`])).id;
  const documento = (await um<{ id: number }>(`
    INSERT INTO documento (empresa_id, obra_id, nome_arquivo, s3_key, sha256, status)
    VALUES ($1, $2, $3, $4, $5, 'concluido') RETURNING id
  `, [empresa, obra, `Documento ${nome}.xlsx`, `busca/${run}/${nome}`, `${run}${nome}`.padEnd(64, "0")])).id;
  const item = (id: string | null, status: string, linha: number) => um<{ id: string }>(`
    INSERT INTO item_planilha (${id ? "id, " : ""}empresa_id, obra_id, documento_id, aba, linha, descricao, unidade, quantidade, status)
    ${id ? "OVERRIDING SYSTEM VALUE" : ""}
    VALUES (${id ? "$6, " : ""}$1, $2, $3, 'Orçamento', $4, $5, 'm³', 10, '${status}') RETURNING id::text AS id
  `, [empresa, obra, documento, linha, `Concreto ${nome} ${status}`, ...(id ? [id] : [])]);
  const itemAprovado = (await item(null, "aprovado", 1)).id;
  const itemPendente = (await item(null, "pendente", 2)).id;
  const itemMaximo = (await item(nome === "A" ? MAXIMO : String(BigInt(MAXIMO) - 1n), "aprovado", 3)).id;
  const texto = (await um<{ id: string }>(`
    INSERT INTO documento_texto (empresa_id, obra_id, documento_id, parte, metodo, texto)
    VALUES ($1, $2, $3, 1, 'pdf', $4) RETURNING id::text AS id
  `, [empresa, obra, documento, `fundação ${nome}`])).id;
  const orcamento = (await um<{ id: string }>(
    "INSERT INTO orcamento (empresa_id, codigo, titulo) VALUES ($1, $2, $3) RETURNING id", [empresa, `ORC-${nome}`, `Orçamento ${nome}`])).id;
  await dono.query("UPDATE orcamento SET total = 123.45 WHERE id = $1", [orcamento]);
  const insumo = (await um<{ id: string }>(
    "INSERT INTO insumo (empresa_id, descricao, unidade) VALUES ($1, $2, 'm³') RETURNING id", [empresa, `Insumo ${nome}`])).id;
  const fornecedor = (await um<{ id: string }>(
    "INSERT INTO fornecedor (empresa_id, razao_social) VALUES ($1, $2) RETURNING id", [empresa, "Fornecedor Gerdau Aços Ltda"])).id;
  await dono.query(
    "INSERT INTO insumo_fornecedor (empresa_id, insumo_id, fornecedor_id, preco) VALUES ($1, $2, $3, 1)", [empresa, insumo, fornecedor]);
  return {
    empresa, obra, documento, itemAprovado, itemPendente, itemMaximo, texto, orcamento, fornecedor, insumo,
    ator: { uid: `busca-${nome}-${run}`, usuario: { id: usuario.id, email: `busca-${nome}-${run}@example.test`, nome: null }, origem: {} },
  };
}

async function historico(lado: Lado, tipo: string, extras: Record<string, unknown> = {}) {
  const colunas = { empresa_id: lado.empresa, documento_id: lado.documento, aba: "Gestão", linha: 1, ...extras };
  const nomes = Object.keys(colunas);
  return (await um<{ id: string }>(
    `INSERT INTO ${tipo} (${nomes.join(", ")}) ${"id" in extras ? "OVERRIDING SYSTEM VALUE" : ""}
     VALUES (${nomes.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id::text AS id`, Object.values(colunas))).id;
}

const refs: Record<"A" | "B", Record<string, ReferenciaHistorico>> = { A: {}, B: {} };

before(async () => {
  if (!host) return;
  const postgresModulo = new PostgresService(config!);
  postgres = postgresModulo;
  busca = new BuscaPostgres(new AcessoPostgres(postgres), new EmpresaService(undefined as never, new AcessoPostgres(postgres)));
  lados.A = await semear("A", "admin");
  lados.B = await semear("B", "engenheiro");
  for (const nome of ["A", "B"] as const) {
    const lado = lados[nome];
    const ref = (tipo: ReferenciaHistorico["tipo"], id: string) => ({ tipo, registro_id: id });
    refs[nome].proposta = ref("controle_proposta", await historico(lado, "controle_proposta", { obra_id: lado.obra, status: "aprovado", descricao: `Proposta ${nome}` }));
    refs[nome].pendente = ref("controle_proposta", await historico(lado, "controle_proposta", { obra_id: lado.obra, status: "pendente", linha: 2 }));
    refs[nome].centro = ref("centro_custo", await historico(lado, "centro_custo", { codigo: `C${nome}`, status: "corrigido", linha: 3 }));
    refs[nome].bruta = ref("planilha_linha", await historico(lado, "planilha_linha", { obra_id: lado.obra, valores: JSON.stringify(["x"]), linha: 4 }));
    refs[nome].maximo = ref("controle_proposta", await historico(lado, "controle_proposta", {
      id: nome === "A" ? MAXIMO : String(BigInt(MAXIMO) - 1n), obra_id: lado.obra, status: "aprovado", linha: 5,
    }));
  }
});

after(async () => {
  if (!host) return;
  const empresas = Object.values(lados).map(({ empresa }) => empresa);
  await dono.query("DELETE FROM empresa WHERE id = ANY($1::uuid[])", [empresas]);
  await dono.query("DELETE FROM usuario WHERE firebase_uid LIKE $1", [`busca-%-${run}`]);
  await dono.end();
  await postgres.onApplicationShutdown();
});

const acessoDe = (lado: Lado, permissoes = ["projeto:ver", "orcamento:ver", "insumo:ver", "preco:ver"]): Acesso => ({ empresa: lado.empresa, permissoes });

test("PostgreSQL real: acessar só libera a empresa em que o ator é membro", opcoes, async () => {
  const { A, B } = lados;
  const acesso = await busca.acessar(A.ator, A.empresa, "projeto:ver");
  assert.equal(acesso.empresa, A.empresa);
  assert.ok(acesso.permissoes.includes("projeto:ver"));
  await assert.rejects(busca.acessar(A.ator, B.empresa, "projeto:ver"), (erro) => erro instanceof ErroAcesso && erro.status === 403);
  await assert.rejects(busca.acessar(B.ator, B.empresa, "preco:ver"), (erro) => erro instanceof ErroAcesso && erro.status === 403);
});

test("PostgreSQL real: o RLS isola as empresas mesmo quando a consulta pede a empresa errada ou não há contexto", opcoes, async () => {
  const { A, B } = lados;
  const contar = (contexto: string, tabela: string, empresa: string) => postgres.transaction(async (client) => {
    await client.query("SELECT set_config('app.empresa_id', $1, true)", [contexto]);
    return Number((await client.query(`SELECT count(*) FROM ${tabela} WHERE empresa_id = $1`, [empresa])).rows[0].count);
  });
  for (const tabela of ["item_planilha", "documento_texto", "orcamento", "fornecedor", "controle_proposta", "centro_custo", "planilha_linha"]) {
    assert.equal(await contar(A.empresa, tabela, B.empresa), 0, `${tabela}: A leu B`);
    assert.equal(await contar(B.empresa, tabela, A.empresa), 0, `${tabela}: B leu A`);
    assert.equal(await contar("", tabela, A.empresa), 0, `${tabela}: sem contexto leu A`);
    assert.ok(await contar(A.empresa, tabela, A.empresa) > 0, `${tabela}: A não leu o próprio`);
  }
});

test("PostgreSQL real: itens e textos confirmam só o que é da empresa, revisado, e mantêm ids bigint exatos", opcoes, async () => {
  const { A, B } = lados;
  const pedidos = [A.itemAprovado, A.itemPendente, A.itemMaximo, B.itemAprovado, B.itemMaximo, "999999999999"];
  const deA = await busca.itens(A.ator, acessoDe(A), pedidos, { mostrarInsumo: false });
  assert.deepEqual([...deA.keys()].sort(), [A.itemAprovado, A.itemMaximo].sort());
  assert.equal(deA.get(MAXIMO)?.id, MAXIMO);
  assert.equal(deA.get(A.itemAprovado)?.obra_id, A.obra);
  assert.equal(deA.get(A.itemAprovado)?.insumo_id, null);
  const deB = await busca.itens(B.ator, acessoDe(B), pedidos, { mostrarInsumo: false });
  assert.deepEqual([...deB.keys()].sort(), [B.itemAprovado, B.itemMaximo].sort());
  assert.deepEqual([...(await busca.itens(A.ator, acessoDe(A), pedidos, { mostrarInsumo: false, obraId: B.obra })).keys()], []);

  const textosA = await busca.textos(A.ator, acessoDe(A), [A.texto, B.texto]);
  assert.deepEqual([...textosA.keys()], [A.texto]);
  assert.equal(textosA.get(A.texto)?.obra_nome, "Obra A");
  assert.deepEqual([...(await busca.textos(A.ator, acessoDe(A), [A.texto], B.obra)).keys()], []);
});

test("PostgreSQL real: orçamentos e fornecedores são da empresa ativa, e o total depende de preco:ver", opcoes, async () => {
  const { A, B } = lados;
  const comPreco = await busca.orcamentos(A.ator, acessoDe(A), [B.orcamento, A.orcamento], 10);
  assert.deepEqual(comPreco.map(({ id }) => id), [A.orcamento]);
  assert.equal(comPreco[0].total, "123.45");
  const semPreco = await busca.orcamentos(A.ator, acessoDe(A, ["orcamento:ver"]), [A.orcamento], 10);
  assert.equal(semPreco[0].total, null);

  const fornecedoresA = await busca.fornecedores(A.ator, acessoDe(A), "gerdau");
  assert.deepEqual(fornecedoresA, { nomes: ["Fornecedor Gerdau Aços Ltda"], insumos: [A.insumo] });
  assert.deepEqual((await busca.fornecedores(B.ator, acessoDe(B), "gerdau")).insumos, [B.insumo]);
});

test("PostgreSQL real: histórico confirma na tabela do tipo, só da empresa ativa, com status e obra do banco", opcoes, async () => {
  const { A, B } = lados;
  const pedidas = [...Object.values(refs.A), ...Object.values(refs.B)];
  const deA = await busca.historico(A.ator, acessoDe(A), pedidas);
  const chavesA = Object.values(refs.A).map(chaveHistorico).sort();
  assert.deepEqual([...deA.keys()].sort(), chavesA);
  assert.equal(deA.get(chaveHistorico(refs.A.proposta))?.status, "aprovado");
  assert.equal(deA.get(chaveHistorico(refs.A.proposta))?.obra_id, A.obra);
  assert.equal(deA.get(chaveHistorico(refs.A.proposta))?.arquivo, "Documento A.xlsx");
  assert.equal(deA.get(chaveHistorico(refs.A.pendente))?.status, "pendente");
  assert.equal(deA.get(chaveHistorico(refs.A.centro))?.obra_id, null);
  assert.equal(deA.get(chaveHistorico(refs.A.bruta))?.status, "bruto");
  assert.equal(deA.get(chaveHistorico(refs.A.maximo))?.status, "aprovado");
  assert.equal(deA.get(chaveHistorico({ tipo: "controle_proposta", registro_id: MAXIMO }))?.linha, 5);
  const deB = await busca.historico(B.ator, acessoDe(B), pedidas);
  assert.deepEqual([...deB.keys()].sort(), Object.values(refs.B).map(chaveHistorico).sort());
  assert.equal(deB.has(chaveHistorico({ tipo: "controle_proposta", registro_id: MAXIMO })), false);
  assert.deepEqual([...(await busca.historico(A.ator, acessoDe(A), Object.values(refs.B))).keys()], []);
  assert.deepEqual([...(await busca.historico(A.ator, acessoDe(A), [{ tipo: "centro_custo", registro_id: refs.A.maximo.registro_id }])).keys()], []);
});

test("PostgreSQL real: a conexão reutilizada alterna entre empresas sem vazar contexto", opcoes, async () => {
  const { A, B } = lados;
  const rodadas = Array.from({ length: 24 }, (_, i) => (i % 2 ? B : A));
  const resultados = await Promise.all(rodadas.map(async (lado) => {
    const itens = await busca.itens(lado.ator, acessoDe(lado), [A.itemAprovado, B.itemAprovado], { mostrarInsumo: false });
    const historicos = await busca.historico(lado.ator, acessoDe(lado), [...Object.values(refs.A), ...Object.values(refs.B)]);
    return { lado, itens: [...itens.keys()], historicos: [...historicos.keys()].sort() };
  }));
  for (const { lado, itens, historicos } of resultados) {
    const nome = lado === A ? "A" : "B";
    assert.deepEqual(itens, [lado.itemAprovado], `itens de ${nome}`);
    assert.deepEqual(historicos, Object.values(refs[nome]).map(chaveHistorico).sort(), `histórico de ${nome}`);
  }
  const semContexto = await postgres.transaction(async (client) =>
    Number((await client.query("SELECT count(*) FROM item_planilha")).rows[0].count));
  assert.equal(semContexto, 0, "uma conexão devolvida ao pool não pode manter o contexto da empresa anterior");
});

test("PostgreSQL real: a busca de histórico não expõe registros de outra empresa que o Meilisearch devolva", opcoes, async () => {
  const { A } = lados;
  const indice = (nome: "A" | "B") => Object.values(refs[nome]).map((ref) => ({
    id: chaveHistorico(ref), tipo: ref.tipo, registro_id: BigInt(ref.registro_id), titulo: `Proposta ${nome}`, codigo: null, texto: "proposta",
  }));
  const meili = new MeiliFalso({ historico: [...indice("B"), ...indice("A")] });
  meili.exibidos.historico = ["id", "tipo", "registro_id", "titulo", "codigo"];
  meili.ignorarFiltros = true;
  meili.resposta = () => ({ hits: [...indice("B"), ...indice("A")], estimatedTotalHits: 10 });
  const servico = new BuscaService(meili, busca);
  const resultado = await servico.historico(A.ator, { empresa: A.empresa, permissoes: ["projeto:ver"] },
    { q: "proposta", incluirPendentes: false, limite: 20, offset: 0 });
  const titulos = new Set(resultado.registros.map((r) => r.titulo));
  assert.deepEqual([...titulos], ["Proposta A"]);
  assert.deepEqual(resultado.registros.map((r) => r.status).sort(), ["aprovado", "aprovado", "corrigido"]);
  assert.ok(resultado.registros.some((r) => r.registro_id === MAXIMO));
  assert.ok(resultado.registros.every((r) => r.obra_id === null || r.obra_id === A.obra));
  assert.ok(resultado.registros.every((r) => r.documento_id === A.documento));
});
