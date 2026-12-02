import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { Pool } from "pg";
import { readConfig } from "../../infra/config/config";
import { PostgresService } from "../../infra/database/postgres.service";
import { EmpresaService, type Ator } from "../empresa/application/empresa.service";
import { ErroAcesso } from "../empresa/domain/acesso";
import { AcessoPostgres } from "../empresa/infra/acesso-postgres";
import { FornecedoresService } from "./application/fornecedores.service";
import { ImportacaoPrecosService } from "./application/importacao-precos.service";
import { PrecosService } from "./application/precos.service";
import { FornecedoresPostgres } from "./infra/fornecedores-postgres";
import { ImportacaoPrecosPostgres } from "./infra/importacao-precos-postgres";
import { lerPlanilha } from "./infra/importacao/leitor-planilha";
import { xlsx } from "./infra/importacao/planilhas-de-teste";
import { PrecosPostgres } from "./infra/precos-postgres";

// Integração com o PostgreSQL do Compose (migrações aplicadas): o dono semeia e confere; o papel de runtime (RLS) importa.
const host = process.env.TRACO_POSTGRES_HOST;
const opcoes = { skip: host ? false : "defina TRACO_POSTGRES_HOST para rodar contra o PostgreSQL do Compose" };
const porta = process.env.TRACO_POSTGRES_PORT ?? "5432";
const run = randomUUID().replaceAll("-", "");
const banco = { host, port: Number(porta), database: process.env.TRACO_POSTGRES_DB ?? "traco" };
const dono = new Pool({ ...banco, user: process.env.TRACO_POSTGRES_USER ?? "traco", password: process.env.TRACO_POSTGRES_PASSWORD ?? "traco_local" });
const config = host ? readConfig({
  APP_ENV: "local", FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099",
  DB_HOST: host, DB_PORT: porta, DB_NAME: banco.database, DB_USER: process.env.TRACO_POSTGRES_USER ?? "traco",
  DB_APP_USER: process.env.TRACO_POSTGRES_APP_USER ?? "traco_app",
  DB_APP_PASSWORD: process.env.TRACO_POSTGRES_APP_PASSWORD ?? "traco_app_local",
}) : undefined;

let postgres: PostgresService;
let importacao: ImportacaoPrecosService;
let precos: PrecosService;
let fornecedores: FornecedoresService;
const empresas: string[] = [];
const atores = {} as Record<"adminA" | "comercialA" | "engenheiroA" | "adminB", Ator>;
let empresaA: string;
let empresaB: string;
let fornecedorA: string;
let insumoA: string;

type Linha = { numero: number; status: string; pendente: boolean; resultado: string | null; preco_id: string | null; valores: Record<string, unknown> };
type Lote = { id: string; estado: string; resultado: Record<string, number> | null; contagens: Record<string, number>; linhas: Linha[] };
const lote = (resultado: object) => (resultado as { lote: Lote }).lote;
const pendencias = (resultado: object) => (resultado as { pendencias?: { numero: number | null; mensagem: string }[] }).pendencias;
const status = (codigo: number) => (erro: unknown) => erro instanceof ErroAcesso && erro.status === codigo;

async function um<T = { id: string }>(sql: string, parametros: unknown[]) {
  return (await dono.query(sql, parametros)).rows[0] as T;
}

async function usuario(empresa: string, nome: string, grupo: string): Promise<Ator> {
  const uid = `impp-${nome}-${run}`;
  const { id } = await um("INSERT INTO usuario (firebase_uid, email) VALUES ($1, $2) RETURNING id", [uid, `${uid}@example.test`]);
  await dono.query("INSERT INTO membro (empresa_id, usuario_id, grupo_id) SELECT $1, $2, id FROM grupo WHERE codigo = $3 AND empresa_id IS NULL",
    [empresa, id, grupo]);
  return { uid, usuario: { id, email: `${uid}@example.test`, nome: null }, origem: {} };
}

async function empresa(nome: string) {
  const { id } = await um("INSERT INTO empresa (nome, plano_id) SELECT $1, id FROM plano WHERE codigo = 'free' RETURNING id", [`ImpP ${nome} ${run}`]);
  empresas.push(id);
  return id;
}

const csv = (texto: string) => Buffer.from(`\uFEFF${texto}`);
const listar = async (busca: string) => ((await precos.listar(atores.adminA, empresaA, { busca, limite: 50, deslocamento: 0 })) as {
  itens: { descricao: string; preco_unitario: string; status: string | null; fonte: string; vigente_desde: string | null; importacao: { lote_id: string } | null }[];
}).itens.filter((item) => item.fonte === "planilha");

before(async () => {
  if (!host) return;
  postgres = new PostgresService(config!);
  const acesso = new AcessoPostgres(postgres);
  const empresaService = new EmpresaService(undefined as never, acesso);
  importacao = new ImportacaoPrecosService(new ImportacaoPrecosPostgres(acesso, empresaService), lerPlanilha);
  precos = new PrecosService(new PrecosPostgres(acesso, empresaService));
  fornecedores = new FornecedoresService(new FornecedoresPostgres(acesso, empresaService));
  empresaA = await empresa("A");
  empresaB = await empresa("B");
  atores.adminA = await usuario(empresaA, "admin-a", "admin");
  atores.comercialA = await usuario(empresaA, "comercial-a", "comercial");
  atores.engenheiroA = await usuario(empresaA, "engenheiro-a", "engenheiro");
  atores.adminB = await usuario(empresaB, "admin-b", "admin");
  fornecedorA = (await um("INSERT INTO fornecedor (empresa_id, razao_social, cnpj) VALUES ($1, 'Fictícia Materiais', '00990022000146') RETURNING id",
    [empresaA])).id;
  insumoA = (await um(`INSERT INTO insumo (empresa_id, codigo, descricao, unidade, categoria, custo_referencia)
    VALUES ($1, '0042', 'Cimento sintético ${run}', 'saco', 'material', 10) RETURNING id`, [empresaA])).id;
  await dono.query("INSERT INTO insumo_fornecedor (empresa_id, insumo_id, fornecedor_id, preco, vigente_desde) VALUES ($1, $2, $3, 30, '2026-06-01')",
    [empresaA, insumoA, fornecedorA]);
});

after(async () => {
  if (!host) return;
  await dono.query("DELETE FROM custo_insumo_referencia WHERE empresa_id = ANY($1::uuid[])", [empresas]);
  await dono.query("DELETE FROM empresa WHERE id = ANY($1::uuid[])", [empresas]);
  await dono.query("DELETE FROM usuario WHERE firebase_uid LIKE $1", [`impp-%-${run}`]);
  await dono.end();
  await postgres.onApplicationShutdown();
});

test("histórico por CSV com BOM e ponto e vírgula: nada publicado antes da confirmação, origem do lote e idempotência", opcoes, async () => {
  const conteudo = csv(`Descrição;Unidade;Preço unitário;Categoria;Quantidade\nTijolo sintético ${run};mil;1.234,56;Material;\n`
    + `Servente sintético ${run};h;0;Mão de obra;10\n`);
  const arquivo = { nome: "historico.csv", conteudo };
  const criado = await importacao.criar(atores.adminA, empresaA, "referencia", arquivo, {});
  const { id } = lote(criado);
  assert.equal((criado as { criado: boolean }).criado, true);
  assert.deepEqual(await listar(run), [], "o lote em revisão não aparece na tabela de preços");

  await assert.rejects(importacao.detalhar(atores.adminB, empresaB, id), status(404), "lote de outra empresa");
  await assert.rejects(importacao.detalhar(atores.comercialA, empresaA, id), status(403), "sem insumo:gerenciar");
  await assert.rejects(importacao.detalhar(atores.engenheiroA, empresaA, id), status(403), "sem preco:ver");
  await assert.rejects(importacao.criar(atores.engenheiroA, empresaA, "referencia", arquivo, {}), status(403));

  assert.ok(pendencias(await importacao.confirmar(atores.adminA, empresaA, id))!.length > 0);
  await importacao.definirParametros(atores.adminA, empresaA, id, {
    convencao_decimal: "virgula", moeda: "BRL", categorias: { material: "material", "mao de obra": "mao_de_obra" },
  });
  assert.deepEqual(pendencias(await importacao.confirmar(atores.adminA, empresaA, id))?.map((p) => p.numero), [3], "zero exige conferência");
  await importacao.editarLinha(atores.adminA, empresaA, id, 3, { conferido: true });
  const confirmado = lote(await importacao.confirmar(atores.adminA, empresaA, id));
  assert.deepEqual(confirmado.resultado, { criados: 2, atualizados: 0, ignorados: 0, excluidas: 0 });

  const itens = await listar(run);
  assert.deepEqual(itens.map((i) => [i.descricao.split(" ")[0], i.preco_unitario, i.status, i.importacao?.lote_id]),
    [["Servente", "0.0000", "aprovado", id], ["Tijolo", "1234.5600", "aprovado", id]]);
  const referencias = await precos.consultarReferencias(atores.adminA, empresaA, { busca: `tijolo ${run}`, limite: 5 });
  assert.equal(referencias.precos[0].origem, "historico.csv");
  const detalhe = await precos.detalhar(atores.adminA, empresaA, confirmado.linhas[0].preco_id!) as {
    linha_planilha: { cabecalho: string; valor: string }[]; revisoes: { acao: string }[]; importacao: { linha: number };
  };
  assert.deepEqual(detalhe.linha_planilha.find((c) => c.cabecalho === "Preço unitário")?.valor, "1.234,56");
  assert.equal(detalhe.revisoes[0].acao, "importar");
  assert.equal(detalhe.importacao.linha, 2);

  assert.deepEqual(lote(await importacao.confirmar(atores.adminA, empresaA, id)).resultado, confirmado.resultado);
  const reenviado = await importacao.criar(atores.adminA, empresaA, "referencia", arquivo, {});
  assert.deepEqual([(reenviado as { criado: boolean }).criado, lote(reenviado).id], [false, id]);
  assert.equal((await listar(run)).length, 2, "repetir não duplica");

  const remapeado = lote(await importacao.criar(atores.adminA, empresaA, "referencia", arquivo, {},
    { descricao: 0, unidade: 1, preco_unitario: 2, categoria: 3, quantidade: null }));
  const arquivos = await dono.query<{ id: string; tem: boolean }>("SELECT id, arquivo IS NOT NULL AS tem FROM importacao_lote WHERE id = ANY($1::uuid[])",
    [[id, remapeado.id]]);
  assert.deepEqual(Object.fromEntries(arquivos.rows.map((r) => [r.id, r.tem])), { [id]: true, [remapeado.id]: false },
    "o mesmo arquivo é guardado uma vez");
});

test("tabela de fornecedor em XLSX: nova vigência vira histórico, tabela antiga não vira a atual, custo do insumo intacto", opcoes, async () => {
  const conteudo = await xlsx({
    Tabela: [
      ["Código do insumo", "Unidade", "Preço unitário", "Vigente desde", "Código no fornecedor"],
      ["0042", "saco", 32.5, new Date(Date.UTC(2026, 10, 1)), "000123"],
      ["0042", "saco", 28, new Date(Date.UTC(2025, 0, 1)), "000123"],
      ["0042", "cx", 300, new Date(Date.UTC(2026, 11, 1)), null],
    ],
  });
  const { id } = lote(await importacao.criar(atores.adminA, empresaA, "fornecedor", { nome: "tabela.xlsx", conteudo }, {}));
  await importacao.definirParametros(atores.adminA, empresaA, id, { moeda: "BRL", fornecedor_id: fornecedorA });
  const previa = await importacao.detalhar(atores.adminA, empresaA, id) as unknown as Lote;
  assert.deepEqual(previa.linhas.map((l) => l.status), ["novo", "alerta", "erro"]);
  await importacao.editarLinha(atores.adminA, empresaA, id, 4, { excluida: true });
  const confirmado = lote(await importacao.confirmar(atores.adminA, empresaA, id));
  assert.deepEqual(confirmado.resultado, { criados: 2, atualizados: 0, ignorados: 0, excluidas: 1 });

  const ficha = await fornecedores.detalhar(atores.adminA, empresaA, fornecedorA) as { precos: { preco: string; vigente_desde: string; codigo_no_fornecedor: string | null }[] };
  assert.deepEqual(ficha.precos.map((p) => [p.vigente_desde, p.preco, p.codigo_no_fornecedor]),
    [["2026-11-01", "32.5000", "000123"], ["2026-06-01", "30.0000", null], ["2025-01-01", "28.0000", "000123"]]);
  const insumo = await um<{ custo: string }>("SELECT custo_referencia::text AS custo FROM insumo WHERE id = $1", [insumoA]);
  assert.equal(insumo.custo, "10.0000");
  const auditoria = await um<{ n: number }>(`SELECT count(*)::int AS n FROM log_auditoria
    WHERE empresa_id = $1 AND entidade = 'insumo_fornecedor' AND dados_depois -> 'origem' ->> 'importacao_lote_id' = $2`, [empresaA, id]);
  assert.equal(auditoria.n, 2);
});

test("concorrência na mesma vigência: duas tabelas com preços diferentes, uma grava e a outra volta como conflito", opcoes, async () => {
  const tabela = (preco: string, extra: string) => csv(`Código do insumo;Unidade;Preço unitário;Vigente desde\n0042;saco;${preco};15/12/2026\n${extra}`);
  const ids: string[] = [];
  for (const [preco, extra] of [["40", ""], ["41", "\n"]]) {
    const { id } = lote(await importacao.criar(atores.adminA, empresaA, "fornecedor", { nome: `c${preco}.csv`, conteudo: tabela(preco, extra) }, {}));
    await importacao.definirParametros(atores.adminA, empresaA, id, { moeda: "BRL", fornecedor_id: fornecedorA });
    ids.push(id);
  }
  const resultados = await Promise.all(ids.map((id) => importacao.confirmar(atores.adminA, empresaA, id)));
  const perdeu = resultados.findIndex((r) => pendencias(r));
  assert.ok(perdeu >= 0, "uma das confirmações volta para revisão");
  assert.equal(lote(resultados[1 - perdeu]).resultado?.criados, 1);
  assert.match(pendencias(resultados[perdeu])![0].mensagem, /já existe outro preço para a mesma vigência/);
  const gravadas = await dono.query("SELECT preco FROM insumo_fornecedor WHERE insumo_id = $1 AND vigente_desde = '2026-12-15'", [insumoA]);
  assert.equal(gravadas.rowCount, 1);
});

test("confirmar o mesmo lote duas vezes ao mesmo tempo grava uma vez só", opcoes, async () => {
  const conteudo = csv(`Descrição;Unidade;Preço unitário;Categoria\nPrego sintético ${run};kg;12;Material\n`);
  const { id } = lote(await importacao.criar(atores.adminA, empresaA, "referencia", { nome: "dupla.csv", conteudo }, {}));
  await importacao.definirParametros(atores.adminA, empresaA, id, { moeda: "BRL", categorias: { material: "material" } });
  const [um1, um2] = await Promise.all([importacao.confirmar(atores.adminA, empresaA, id), importacao.confirmar(atores.adminA, empresaA, id)]);
  assert.deepEqual(lote(um1).resultado, lote(um2).resultado);
  assert.equal((await listar(`prego sintético ${run}`)).length, 1);
});

test("RLS: o papel da aplicação não lê preços importados nem lotes de outra empresa", opcoes, async () => {
  const app = new Pool({ ...banco, user: config!.database.user, password: config!.database.password });
  const cliente = await app.connect();
  try {
    await cliente.query("BEGIN");
    await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresaB]);
    const { rows: [contagem] } = await cliente.query<{ lotes: number; precos: number; vigencias: number }>(`
      SELECT (SELECT count(*)::int FROM importacao_lote WHERE empresa_id = $1) AS lotes,
             (SELECT count(*)::int FROM custo_insumo_referencia WHERE importacao_lote_id IS NOT NULL AND empresa_id = $1) AS precos,
             (SELECT count(*)::int FROM insumo_fornecedor WHERE empresa_id = $1) AS vigencias
    `, [empresaA]);
    assert.deepEqual(contagem, { lotes: 0, precos: 0, vigencias: 0 });
  } finally {
    await cliente.query("ROLLBACK");
    cliente.release();
    await app.end();
  }
});
