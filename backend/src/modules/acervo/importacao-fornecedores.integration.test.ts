import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { Pool } from "pg";
import { readConfig } from "../../infra/config/config";
import { PostgresService } from "../../infra/database/postgres.service";
import { EmpresaService, type Ator } from "../empresa/application/empresa.service";
import { ErroAcesso } from "../empresa/domain/acesso";
import { AcessoPostgres } from "../empresa/infra/acesso-postgres";
import { FornecedoresService } from "./application/fornecedores.service";
import { ImportacaoFornecedoresService } from "./application/importacao-fornecedores.service";
import { FornecedoresPostgres } from "./infra/fornecedores-postgres";
import { ImportacaoFornecedoresPostgres } from "./infra/importacao-fornecedores-postgres";
import { lerPlanilha } from "./infra/importacao/leitor-planilha";
import { comMacros, xlsx } from "./infra/importacao/planilhas-de-teste";

// Integração com o PostgreSQL do Compose (migrações aplicadas): o dono semeia e confere; o papel de runtime (RLS) importa.
const host = process.env.TRACO_POSTGRES_HOST;
const opcoes = { skip: host ? false : "defina TRACO_POSTGRES_HOST para rodar contra o PostgreSQL do Compose" };
const porta = process.env.TRACO_POSTGRES_PORT ?? "5432";
const run = randomUUID().replaceAll("-", "");
const banco = {
  host, port: Number(porta), database: process.env.TRACO_POSTGRES_DB ?? "traco",
};
const dono = new Pool({ ...banco, user: process.env.TRACO_POSTGRES_USER ?? "traco", password: process.env.TRACO_POSTGRES_PASSWORD ?? "traco_local" });
const config = host ? readConfig({
  APP_ENV: "local", FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099",
  DB_HOST: host, DB_PORT: porta, DB_NAME: banco.database, DB_USER: process.env.TRACO_POSTGRES_USER ?? "traco",
  DB_APP_USER: process.env.TRACO_POSTGRES_APP_USER ?? "traco_app",
  DB_APP_PASSWORD: process.env.TRACO_POSTGRES_APP_PASSWORD ?? "traco_app_local",
}) : undefined;

const CNPJ_CADASTRADO = "00990011000166";
const CNPJ_NOVO = "00990022000146";
const CNPJ_DISPUTADO = "00990033000126";

let postgres: PostgresService;
let importacao: ImportacaoFornecedoresService;
let fornecedores: FornecedoresService;
const empresas: string[] = [];
const atores = {} as Record<"adminA" | "comercialA" | "adminB", Ator>;
let empresaA: string;
let empresaB: string;

type Linha = { numero: number; status: string; pendente: boolean; resultado: string | null; fornecedor_id: string | null;
  valores: Record<string, unknown>; original: Record<string, unknown> };
type Lote = { id: string; estado: string; sha256: string; resultado: Record<string, number> | null; contagens: Record<string, number>; linhas: Linha[] };
const lote = (resultado: object) => (resultado as { lote: Lote }).lote;
const pendencias = (resultado: object) => (resultado as { pendencias?: { numero: number; mensagem: string }[] }).pendencias;

async function um<T = { id: string }>(sql: string, parametros: unknown[]) {
  return (await dono.query(sql, parametros)).rows[0] as T;
}

async function usuario(empresa: string, nome: string, grupo: string): Promise<Ator> {
  const uid = `imp-${nome}-${run}`;
  const { id } = await um("INSERT INTO usuario (firebase_uid, email) VALUES ($1, $2) RETURNING id", [uid, `${uid}@example.test`]);
  await dono.query("INSERT INTO membro (empresa_id, usuario_id, grupo_id) SELECT $1, $2, id FROM grupo WHERE codigo = $3 AND empresa_id IS NULL",
    [empresa, id, grupo]);
  return { uid, usuario: { id, email: `${uid}@example.test`, nome: null }, origem: {} };
}

async function empresa(nome: string) {
  const { id } = await um("INSERT INTO empresa (nome, plano_id) SELECT $1, id FROM plano WHERE codigo = 'free' RETURNING id", [`Imp ${nome} ${run}`]);
  empresas.push(id);
  return id;
}

const nomes = async (ator: Ator, id: string) => ((await fornecedores.listar(ator, id)) as { razao_social: string }[]).map((f) => f.razao_social);
const status403 = (erro: unknown) => erro instanceof ErroAcesso && erro.status === 403;
const status404 = (erro: unknown) => erro instanceof ErroAcesso && erro.status === 404;

before(async () => {
  if (!host) return;
  postgres = new PostgresService(config!);
  const acesso = new AcessoPostgres(postgres);
  const empresaService = new EmpresaService(undefined as never, acesso);
  importacao = new ImportacaoFornecedoresService(new ImportacaoFornecedoresPostgres(acesso, empresaService), lerPlanilha);
  fornecedores = new FornecedoresService(new FornecedoresPostgres(acesso, empresaService));
  empresaA = await empresa("A");
  empresaB = await empresa("B");
  atores.adminA = await usuario(empresaA, "admin-a", "admin");
  atores.comercialA = await usuario(empresaA, "comercial-a", "comercial");
  atores.adminB = await usuario(empresaB, "admin-b", "admin");
  await dono.query("INSERT INTO fornecedor (empresa_id, razao_social, cnpj, cidade, telefone) VALUES ($1, 'Cadastrado Exemplo', $2, 'Londrina', NULL)",
    [empresaA, CNPJ_CADASTRADO]);
});

after(async () => {
  if (!host) return;
  await dono.query("DELETE FROM empresa WHERE id = ANY($1::uuid[])", [empresas]);
  await dono.query("DELETE FROM usuario WHERE firebase_uid LIKE $1", [`imp-%-${run}`]);
  await dono.end();
  await postgres.onApplicationShutdown();
});

test("XLSM: prévia fora do cadastro, pendências, correção, atualização sem apagar e confirmação idempotente", opcoes, async () => {
  const conteudo = comMacros(await xlsx({
    Capa: [["Planilha sintética"]],
    Fornecedores: [
      ["Lista de fornecedores"], [],
      ["Razão social", "CNPJ", "Cidade", "Telefone", "UF", "Ativo"],
      ["Novo Exemplo Ltda", "00.990.022/0001-46", "São José", null, "sc", "sim"],
      ["Cadastrado Exemplo", CNPJ_CADASTRADO, null, "(41) 0000-0000", null, null],
      [null, null, "Sem razão", null, null, null],
    ],
  }));
  const arquivo = { nome: "fornecedores.xlsm", conteudo };
  const leitura = await importacao.lerArquivo(atores.adminA, empresaA, arquivo, { aba: "Fornecedores", linha_cabecalho: 3 });
  assert.deepEqual(leitura.alertas.length, 1);
  assert.equal(leitura.mapeamento.cnpj, 1);

  const criado = await importacao.criar(atores.adminA, empresaA, arquivo, { aba: "Fornecedores", linha_cabecalho: 3 });
  const { id } = lote(criado);
  assert.equal((criado as { criado: boolean }).criado, true);
  assert.deepEqual(lote(criado).linhas.map((l) => [l.numero, l.status]), [[4, "novo"], [5, "duplicado"], [6, "erro"]]);
  assert.equal(lote(criado).linhas[0].valores.cnpj, CNPJ_NOVO);
  assert.equal(lote(criado).sha256, createHash("sha256").update(conteudo).digest("hex"));
  assert.deepEqual(await nomes(atores.adminA, empresaA), ["Cadastrado Exemplo"], "candidatos ficam fora da listagem");
  const guardado = await um<{ tamanho: number; enviado_por: string }>(
    "SELECT length(arquivo) AS tamanho, enviado_por FROM importacao_lote WHERE id = $1", [id]);
  assert.deepEqual([guardado.tamanho, guardado.enviado_por], [conteudo.length, atores.adminA.usuario.id]);

  await assert.rejects(importacao.detalhar(atores.adminB, empresaB, id), status404, "lote de outra empresa");
  await assert.rejects(importacao.confirmar(atores.adminB, empresaB, id), status404);
  await assert.rejects(importacao.editarLinha(atores.adminB, empresaB, id, 4, { excluida: true }), status404);
  await assert.rejects(importacao.detalhar(atores.comercialA, empresaA, id), status403, "sem fornecedor:gerenciar");
  await assert.rejects(importacao.criar(atores.comercialA, empresaA, arquivo, {}), status403);

  assert.deepEqual(pendencias(await importacao.confirmar(atores.adminA, empresaA, id))?.map((p) => p.numero), [5, 6]);
  await importacao.editarLinha(atores.adminA, empresaA, id, 6, { valores: { razao_social: "Corrigido Exemplo" } });
  await importacao.editarLinha(atores.adminA, empresaA, id, 5, { acao: "atualizar" });
  const confirmado = lote(await importacao.confirmar(atores.adminA, empresaA, id));
  assert.equal(confirmado.estado, "confirmado");
  assert.deepEqual(confirmado.resultado, { criados: 2, atualizados: 1, ignorados: 0, excluidas: 0 });
  assert.deepEqual(await nomes(atores.adminA, empresaA), ["Cadastrado Exemplo", "Corrigido Exemplo", "Novo Exemplo Ltda"]);

  const atualizado = await um<{ cidade: string; telefone: string; ativo: boolean }>(
    "SELECT cidade, telefone, ativo FROM fornecedor WHERE empresa_id = $1 AND cnpj = $2", [empresaA, CNPJ_CADASTRADO]);
  assert.deepEqual(atualizado, { cidade: "Londrina", telefone: "(41) 0000-0000", ativo: true }, "vazio na planilha não apaga");
  const novo = await um<{ uf: string; cnpj: string; contato: string | null }>(
    "SELECT uf, cnpj, contato FROM fornecedor WHERE empresa_id = $1 AND cnpj = $2", [empresaA, CNPJ_NOVO]);
  assert.deepEqual(novo, { uf: "SC", cnpj: CNPJ_NOVO, contato: null });
  const auditoria = await dono.query<{ acao: string; origem: { linha: number; aba: string } }>(`
    SELECT acao, dados_depois -> 'origem' AS origem FROM log_auditoria
    WHERE empresa_id = $1 AND entidade = 'fornecedor' AND dados_depois -> 'origem' ->> 'importacao_lote_id' = $2 ORDER BY id
  `, [empresaA, id]);
  assert.deepEqual(auditoria.rows.map((r) => [r.acao, r.origem.linha, r.origem.aba]),
    [["criar", 4, "Fornecedores"], ["alterar", 5, "Fornecedores"], ["criar", 6, "Fornecedores"]]);

  const denovo = lote(await importacao.confirmar(atores.adminA, empresaA, id));
  assert.deepEqual(denovo.resultado, confirmado.resultado);
  const reenviado = await importacao.criar(atores.adminA, empresaA, arquivo, { aba: "Fornecedores", linha_cabecalho: 3 });
  assert.deepEqual([(reenviado as { criado: boolean }).criado, lote(reenviado).id, lote(reenviado).estado], [false, id, "confirmado"]);
  assert.equal((await nomes(atores.adminA, empresaA)).length, 3, "repetir não duplica");

  const outraLeitura = lote(await importacao.criar(atores.adminA, empresaA, arquivo, { aba: "Fornecedores", linha_cabecalho: 3 },
    { razao_social: 0, cnpj: 1, cidade: 2, telefone: 3, uf: null, ativo: null }));
  assert.notEqual(outraLeitura.id, id);
  assert.deepEqual(outraLeitura.linhas.map((l) => l.status), ["duplicado", "duplicado", "erro"], "o cadastro já tem os CNPJs");
});

test("o mesmo arquivo enviado ao mesmo tempo vira um lote só", opcoes, async () => {
  const conteudo = Buffer.from(`Razão social;CNPJ\nParalelo Exemplo;\n${run}\n`);
  const lotes = await Promise.all(Array.from({ length: 4 }, () =>
    importacao.criar(atores.adminA, empresaA, { nome: "paralelo.csv", conteudo }, {})));
  assert.equal(new Set(lotes.map((l) => lote(l).id)).size, 1);
  assert.equal(lotes.filter((l) => (l as { criado: boolean }).criado).length, 1);
});

test("duas importações concorrentes do mesmo CNPJ: uma grava, a outra volta para revisão sem gravar nada", opcoes, async () => {
  const csv = (extra: string) => Buffer.from(`Razão social;CNPJ\nDisputado Exemplo;${CNPJ_DISPUTADO}\n${extra};\n`);
  const primeiro = lote(await importacao.criar(atores.adminB, empresaB, { nome: "um.csv", conteudo: csv("Só no primeiro") }, {}));
  const segundo = lote(await importacao.criar(atores.adminB, empresaB, { nome: "dois.csv", conteudo: csv("Só no segundo") }, {}));
  const resultados = await Promise.all([primeiro, segundo].map(({ id }) => importacao.confirmar(atores.adminB, empresaB, id)));
  const perdeu = resultados.findIndex((r) => pendencias(r));
  assert.ok(perdeu >= 0, "uma das confirmações precisa voltar para revisão");
  const venceu = 1 - perdeu;
  assert.equal(lote(resultados[venceu]).resultado?.criados, 2);
  assert.deepEqual(pendencias(resultados[perdeu])?.map((p) => p.numero), [2]);
  assert.match(pendencias(resultados[perdeu])![0].mensagem, /^Linha 2: o CNPJ já está cadastrado/);

  const cadastrados = await nomes(atores.adminB, empresaB);
  assert.equal(cadastrados.includes(perdeu === 0 ? "Só no primeiro" : "Só no segundo"), false, "a outra linha do lote também não entrou");
  assert.equal(cadastrados.filter((nome) => nome === "Disputado Exemplo").length, 1);
  const perdedor = await um<{ estado: string }>("SELECT estado FROM importacao_lote WHERE id = $1", [[primeiro, segundo][perdeu].id]);
  assert.equal(perdedor.estado, "em_revisao");
  assert.equal((await nomes(atores.adminA, empresaA)).some((nome) => nome.startsWith("Disputado")), false, "a empresa A não vê nada da B");
});

test("conflito na gravação (cadastro manual simultâneo) desfaz as linhas já gravadas do lote", opcoes, async () => {
  const cnpj = "00990044000106";
  const { id } = lote(await importacao.criar(atores.adminB, empresaB,
    { nome: "rollback.csv", conteudo: Buffer.from(`Razão social;CNPJ\nGravada Antes Exemplo;\nConflitante Exemplo;${cnpj}\n`) }, {}));
  const manual = await dono.connect();
  try {
    await manual.query("BEGIN");
    await manual.query("INSERT INTO fornecedor (empresa_id, razao_social, cnpj) VALUES ($1, 'Cadastro Manual Exemplo', $2)", [empresaB, cnpj]);
    const confirmacao = importacao.confirmar(atores.adminB, empresaB, id);
    for (let tentativa = 0; tentativa < 100; tentativa++) {
      const { rows: [espera] } = await dono.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM pg_stat_activity WHERE usename = $1 AND wait_event_type = 'Lock'", [config!.database.user]);
      if (espera.n > 0) break;
      await new Promise((pronto) => setTimeout(pronto, 50));
    }
    await manual.query("COMMIT");
    const resultado = await confirmacao;
    assert.deepEqual(pendencias(resultado)?.map((p) => p.numero), [3]);
    assert.match(pendencias(resultado)![0].mensagem, /cadastrado por outra pessoa durante a confirmação/);
  } finally {
    manual.release();
  }
  assert.equal((await nomes(atores.adminB, empresaB)).includes("Gravada Antes Exemplo"), false, "a linha 2 foi desfeita");
  const auditoria = await um<{ n: number }>(
    "SELECT count(*)::int AS n FROM log_auditoria WHERE dados_depois -> 'origem' ->> 'importacao_lote_id' = $1", [id]);
  assert.equal(auditoria.n, 0);
  assert.equal((await um<{ estado: string }>("SELECT estado FROM importacao_lote WHERE id = $1", [id])).estado, "em_revisao");
  const corrigido = lote(await importacao.editarLinha(atores.adminB, empresaB, id, 3, { acao: "ignorar" }));
  assert.equal(corrigido.contagens.pendentes, 0);
  assert.deepEqual(lote(await importacao.confirmar(atores.adminB, empresaB, id)).resultado, { criados: 1, atualizados: 0, ignorados: 1, excluidas: 0 });
});

test("RLS: o papel de runtime não enxerga lotes nem linhas de outra empresa", opcoes, async () => {
  const app = new Pool({ ...banco, user: config!.database.user, password: config!.database.password });
  try {
    const cliente = await app.connect();
    try {
      await cliente.query("BEGIN");
      await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresaB]);
      const lotes = await cliente.query("SELECT count(*)::int AS n FROM importacao_lote WHERE empresa_id = $1", [empresaA]);
      const linhas = await cliente.query("SELECT count(*)::int AS n FROM importacao_linha WHERE empresa_id = $1", [empresaA]);
      assert.deepEqual([lotes.rows[0].n, linhas.rows[0].n], [0, 0]);
      await assert.rejects(cliente.query(`INSERT INTO importacao_lote (empresa_id, tipo, nome_arquivo, formato, arquivo, sha256, chave,
        linha_cabecalho, cabecalhos, mapeamento, total_linhas) VALUES ($1, 'fornecedor', 'x.csv', 'csv', '\\x00', 'h', 'c', 1, '[]', '{}', 0)`,
      [empresaA]), /row-level security/);
      await cliente.query("ROLLBACK");
    } finally {
      cliente.release();
    }
  } finally {
    await app.end();
  }
});

