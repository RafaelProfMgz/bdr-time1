import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { Pool } from "pg";
import { readConfig } from "../../../infra/config/config";
import { PostgresService } from "../../../infra/database/postgres.service";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import { jsonPython } from "../domain/assistente";
import { PlanejamentoPostgres } from "./planejamento-postgres";

// Integração com o PostgreSQL do Compose (migrações aplicadas): o dono semeia, o papel de runtime (sem BYPASSRLS) consulta.
const host = process.env.TRACO_POSTGRES_HOST ?? (process.env.TRACO_INTEGRATION_URL ? "127.0.0.1" : undefined);
const opcoes = { skip: host ? false : "defina TRACO_POSTGRES_HOST (ou TRACO_INTEGRATION_URL) para rodar contra o PostgreSQL do Compose" };
const porta = process.env.TRACO_POSTGRES_PORT ?? "5432";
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
}) : undefined;

type Lado = { empresa: string; ator: Ator; recente: number; antiga: number; semAno: number };
const lados = {} as Record<"A" | "B", Lado>;
let postgres: PostgresService;
let dados: PlanejamentoPostgres;

async function um<T>(sql: string, parametros: unknown[]) {
  return (await dono.query(sql, parametros)).rows[0] as T;
}

async function semear(nome: "A" | "B"): Promise<Lado> {
  const { id: empresa } = await um<{ id: string }>(
    "INSERT INTO empresa (nome, plano_id) SELECT $1, id FROM plano WHERE codigo = 'free' RETURNING id", [`Planejar ${nome} ${run}`]);
  const { id: usuario } = await um<{ id: string }>(
    "INSERT INTO usuario (firebase_uid, email) VALUES ($1, $2) RETURNING id", [`plan-${nome}-${run}`, `plan-${nome}-${run}@example.test`]);
  await dono.query(
    "INSERT INTO membro (empresa_id, usuario_id, grupo_id) SELECT $1, $2, id FROM grupo WHERE codigo = 'admin' AND empresa_id IS NULL",
    [empresa, usuario]);
  const nova = async (titulo: string, ano: number | null, area: string | null) => (await um<{ id: number }>(
    "INSERT INTO obra (empresa_id, nome, tipologia, ano, area_m2, uf) VALUES ($1, $2, $3, $4, $5, 'SP') RETURNING id",
    [empresa, `${titulo} ${nome}`, `Galpão ${nome}`, ano, area])).id;
  const antiga = await nova("Antiga", 2010, "0.01");
  const recente = await nova("Recente", 2022, "1000.50");
  const semAno = await nova("Sem ano", null, null);
  const documento = async (obra: number, arquivo: string) => (await um<{ id: number }>(`
    INSERT INTO documento (empresa_id, obra_id, nome_arquivo, s3_key, sha256, status)
    VALUES ($1, $2, $3, $4, $5, 'concluido') RETURNING id
  `, [empresa, obra, arquivo, `plan/${run}/${nome}/${arquivo}`, `${run}${nome}${arquivo}`.slice(0, 64).padEnd(64, "0")])).id;
  const doc = await documento(recente, `Orcamento ${nome}.xlsx`);
  const outro = await documento(recente, `Outro ${nome}.xlsx`);
  const campo = (obra: number, campo_: string, valor: string, status: string) => dono.query(`
    INSERT INTO campo_extraido (empresa_id, obra_id, documento_id, campo, valor, status) VALUES ($1, $2, $3, $4, $5, $6)
  `, [empresa, obra, doc, campo_, valor, status]);
  await campo(recente, "comprimento", "40", "aprovado");
  await campo(recente, "comprimento", "1.234,50", "corrigido");
  await campo(recente, "largura", "20", "pendente");
  await campo(recente, "capacidade", "-1", "aprovado");
  await campo(recente, "fundacao", "  Hélice contínua  ", "aprovado");
  const item = (documento_: number, linha: number, status: string) => dono.query(`
    INSERT INTO item_planilha (empresa_id, obra_id, documento_id, aba, linha, descricao, unidade, quantidade, status)
    VALUES ($1, $2, $3, 'Orçamento', $4, 'Concreto', 'm³', 10, $5)
  `, [empresa, recente, documento_, linha, status]);
  await item(doc, 1, "aprovado");
  await item(doc, 2, "aprovado");
  await item(outro, 1, "aprovado");
  await item(outro, 2, "pendente");
  await item(outro, 3, "pendente");
  const indicador = (fonte: string, chave: string, valor: string, linha: number, status: string) => dono.query(`
    INSERT INTO obra_indicador (empresa_id, obra_id, obra_referencia, fonte, coluna, indicador, chave, valor, documento_id, aba, linha, status)
    VALUES ($1, $2, 'Ref', $3, 1, $4, $4, $5, $6, 'Geral', $7, $8)
  `, [empresa, recente, fonte, chave, valor, doc, linha, status]);
  await indicador("historico_concreto", "m3_orcado", "1200.000000", 3, "aprovado");
  await indicador("historico_concreto", "m3_orcado", "999", 4, "aprovado");
  await indicador("historico_geral", "prazo_real", "12.5", 5, "pendente");
  await indicador("historico_geral", "preco_total", "10", 6, "aprovado");
  await dono.query(`
    INSERT INTO armazem_graneleiro (empresa_id, obra_id, obra_referencia, tipo, vao, area, documento_id, aba, linha, status)
    VALUES ($1, $2, 'Armazém 1', 'Semi-V', 32.5, NULL, $3, 'Armazéns', 7, 'aprovado'),
           ($1, $2, 'Armazém 2', 'Plano', 10, NULL, $3, 'Armazéns', 8, 'rejeitado')
  `, [empresa, recente, doc]);
  return {
    empresa, recente, antiga, semAno,
    ator: { uid: `plan-${nome}-${run}`, usuario: { id: usuario, email: `plan-${nome}-${run}@example.test`, nome: null }, origem: {} },
  };
}

before(async () => {
  if (!config) return;
  lados.A = await semear("A");
  lados.B = await semear("B");
  postgres = new PostgresService(config);
  const acesso = new AcessoPostgres(postgres);
  dados = new PlanejamentoPostgres(acesso, new EmpresaService(undefined as never, acesso));
});

after(async () => {
  if (!config) return;
  await dono.query("DELETE FROM empresa WHERE id = ANY($1::uuid[])", [Object.values(lados).map(({ empresa }) => empresa)]);
  await dono.query("DELETE FROM usuario WHERE firebase_uid LIKE $1", [`plan-%-${run}`]);
  await dono.end();
  await postgres?.onApplicationShutdown();
});

test("referências: só da empresa ativa, ordem do legado, medidas revisadas e arquivo de origem", opcoes, async () => {
  const { A, B } = lados;
  const acesso = await dados.acessar(A.ator, A.empresa, "obra:ver");
  const refs = await dados.referencias(A.ator, acesso, [A.semAno, A.antiga, A.recente, B.recente]);
  assert.deepEqual(refs.map((r) => r.id), [A.recente, A.antiga, A.semAno]);
  assert.deepEqual(refs[0], {
    id: A.recente, nome: "Recente A", tipologia: "Galpão A", cidade: null, uf: "SP", ano: 2022, area_m2: "1000.50", status: refs[0].status,
    comprimento: "1234.50", largura: null, altura: null, capacidade: null, fundacao: "Hélice contínua", arquivo: "Orcamento A.xlsx",
  });
  assert.equal(refs[1].area_m2, "0.01");
  assert.equal(refs[2].arquivo, null);
  await assert.rejects(dados.acessar(A.ator, B.empresa, "obra:ver"), (e: ErroAcesso) => e.status === 403);
});

test("tipologias e contexto técnico só da empresa ativa e só revisados, sem dinheiro", opcoes, async () => {
  const { A, B } = lados;
  const acesso = await dados.acessar(A.ator, A.empresa, "obra:ver");
  assert.deepEqual(await dados.tipologias(A.ator, acesso, 200), ["Galpão A"]);
  const contexto = await dados.contextoTecnico(A.ator, acesso, [A.recente, B.recente]);
  assert.deepEqual([...contexto.keys()], [A.recente]);
  assert.equal(jsonPython(contexto.get(A.recente) as never),
    '{"indicadores": {"Concreto orçado (m³)": {"valor": 1200.0, "origem": "Orcamento A.xlsx · Geral · linha 3"}}, '
    + '"armazens": [{"obra_referencia": "Armazém 1", "tipo": "Semi-V", "vao": 32.5, "origem": "Armazéns · linha 7"}]}');
  assert.deepEqual(await dados.contextoTecnico(A.ator, acesso, []), new Map());
});
