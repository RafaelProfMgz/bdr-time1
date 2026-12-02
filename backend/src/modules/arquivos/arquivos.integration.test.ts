import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { Pool } from "pg";
import type { Config } from "../../infra/config/config";
import { PostgresService } from "../../infra/database/postgres.service";
import { EmpresaService, type Ator } from "../empresa/application/empresa.service";
import { ErroAcesso } from "../empresa/domain/acesso";
import { AcessoPostgres } from "../empresa/infra/acesso-postgres";
import { ArquivosService, type Resposta } from "./application/arquivos.service";
import { ArmazenamentoS3 } from "./infra/armazenamento-s3";
import { ArquivosPostgres } from "./infra/arquivos-postgres";

const endpoint = process.env.TRACO_ARQUIVOS_S3_ENDPOINT;
const host = process.env.TRACO_POSTGRES_HOST ?? "127.0.0.1";
const port = Number(process.env.TRACO_POSTGRES_PORT ?? "5432");
const bucket = "traco-documentos";
const run = randomUUID();

const lido = <T>(valor: T) => () => ({ ok: true as const, valor });
const aceito = <T>(resposta: Resposta<T>) => {
  assert.ok("ok" in resposta, JSON.stringify(resposta));
  return resposta.ok;
};
async function falha(promessa: Promise<unknown>) {
  try {
    await promessa;
  } catch (erro) {
    assert.ok(erro instanceof ErroAcesso, String(erro));
    return [erro.status, erro.message];
  }
  assert.fail("devia falhar");
}
const sha = (conteudo: Buffer) => createHash("sha256").update(conteudo).digest("hex");

test("Postgres com RLS e MinIO reais: envio direto ao S3, confirmação, leitura e isolamento entre empresas",
  { skip: endpoint ? false : "defina TRACO_ARQUIVOS_S3_ENDPOINT para rodar com o MinIO" }, async (t) => {
    assert.match(endpoint!, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
    process.env.AWS_ACCESS_KEY_ID ??= "minio_local";
    process.env.AWS_SECRET_ACCESS_KEY ??= "minio_local_secret";

    const dono = new Pool({ host, port, database: "traco", user: "traco", password: "traco_local" });
    const postgres = new PostgresService({
      timeout: 5000,
      database: { host, port, database: "traco", user: "traco_app", password: "traco_app_local", max: 3 },
    } as Config);
    const config = { region: "us-east-1", bucket, s3Endpoint: endpoint, queueUrl: undefined, sqsEndpoint: undefined };
    const armazenamento = new ArmazenamentoS3(config, 5000);
    t.after(async () => {
      armazenamento.onApplicationShutdown();
      await postgres.onApplicationShutdown();
      await dono.end();
    });

    const admin = new S3Client({ region: "us-east-1", endpoint, forcePathStyle: true });
    try {
      await admin.send(new CreateBucketCommand({ Bucket: bucket }));
    } catch (erro) {
      assert.match((erro as Error).name, /BucketAlready/);
    }
    admin.destroy();

    const um = async <T>(sql: string, valores: unknown[]) => (await dono.query<{ id: T }>(sql, valores)).rows[0].id;
    const plano = await um<string>("SELECT id FROM plano ORDER BY codigo LIMIT 1", []);
    const empresa = (nome: string) => um<string>("INSERT INTO empresa (nome, plano_id) VALUES ($1, $2) RETURNING id", [`${nome} ${run}`, plano]);
    const [a, b] = [await empresa("arquivos-a"), await empresa("arquivos-b")];
    const usuarioId = await um<string>("INSERT INTO usuario (firebase_uid, email) VALUES ($1, $2) RETURNING id", [`uid-${run}`, `u-${run}@example.test`]);
    const grupo = (codigo: string) => um<string>("SELECT id FROM grupo WHERE empresa_id IS NULL AND codigo = $1", [codigo]);
    await dono.query("INSERT INTO membro (empresa_id, usuario_id, grupo_id) VALUES ($1, $3, $4), ($2, $3, $5)",
      [a, b, usuarioId, await grupo("admin"), await grupo("comercial")]);
    const obraA = await um<number>("INSERT INTO obra (empresa_id, nome, tipologia) VALUES ($1, 'Obra A', 'galpao') RETURNING id", [a]);
    const obraB = await um<number>("INSERT INTO obra (empresa_id, nome, tipologia) VALUES ($1, 'Obra B', 'galpao') RETURNING id", [b]);
    const fornecedorA = await um<string>("INSERT INTO fornecedor (empresa_id, razao_social) VALUES ($1, 'Fornecedor A') RETURNING id", [a]);
    const importado = await um<number>(`
      INSERT INTO documento (empresa_id, obra_id, nome_arquivo, s3_key, sha256, status)
      VALUES ($1, $2, 'importado.pdf', $3, $4, 'concluido') RETURNING id
    `, [a, obraA, `local/${run}/importado.pdf`, sha(Buffer.from(`importado-${run}`))]);

    const ator = { uid: `uid-${run}`, usuario: { id: usuarioId, email: `u-${run}@example.test`, nome: null }, origem: { ip: "127.0.0.1" } } as Ator;
    const servico = new ArquivosService(
      new ArquivosPostgres(new AcessoPostgres(postgres), new EmpresaService({} as never, new AcessoPostgres(postgres))),
      armazenamento,
    );

    const conteudo = Buffer.from(`conteúdo inventado ${run}`);
    const novo = (extras = {}) => ({
      nome_arquivo: "Projeto/Planta Baixa.PDF", tamanho_bytes: conteudo.length, sha256: sha(conteudo), content_type: "application/pdf",
      entidade: "obra" as const, entidade_id: String(obraA), disciplina: "Arquitetura", ...extras,
    });

    const criado = aceito(await servico.registrar(ator, a, lido(novo())));
    assert.deepEqual([criado.ja_existia, criado.arquivo.status, criado.arquivo.nome_arquivo, criado.arquivo.extensao],
      [false, "na_fila", "Planta Baixa.PDF", "pdf"]);
    assert.equal(criado.arquivo.s3_key, `empresas/${a}/arquivos/${sha(conteudo)}.pdf`);
    assert.match(criado.arquivo.criado_em, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?Z$/);
    const id = criado.arquivo.id;

    assert.deepEqual(await falha(servico.confirmar(ator, a, lido(id))), [409, "O envio do arquivo ainda não terminou."]);
    assert.deepEqual(await falha(servico.urlDeLeitura(ator, a, lido(id))), [409, "Arquivo sem cópia disponível para abrir."]);

    const envio = await fetch(criado.upload_url!, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: conteudo });
    assert.equal(envio.status, 200, await envio.text());
    const semTipo = await fetch(criado.upload_url!, { method: "PUT", body: conteudo });
    assert.notEqual(semTipo.status, 200);

    const confirmado = aceito(await servico.confirmar(ator, a, lido(id)));
    assert.deepEqual([confirmado.status, confirmado.tamanho_bytes], ["concluido", String(conteudo.length)]);
    assert.equal(aceito(await servico.confirmar(ator, a, lido(id))).status, "concluido");

    const leitura = aceito(await servico.urlDeLeitura(ator, a, lido(id)));
    assert.equal(leitura.expira_em_segundos, 300);
    assert.equal(new URL(leitura.url).searchParams.get("X-Amz-Expires"), "300");
    const baixado = await fetch(leitura.url);
    assert.equal(baixado.status, 200);
    assert.deepEqual(Buffer.from(await baixado.arrayBuffer()), conteudo);

    const repetido = aceito(await servico.registrar(ator, a, lido(novo({ entidade: "fornecedor", entidade_id: fornecedorA.toUpperCase() }))));
    assert.deepEqual([repetido.ja_existia, repetido.upload_url, repetido.arquivo.id], [true, null, id]);
    aceito(await servico.registrar(ator, a, lido(novo())));
    const daObra = aceito(await servico.listar(ator, a, lido({ entidade: "obra" as const, entidade_id: String(obraA) })));
    assert.deepEqual(daObra.map(({ id: x }) => x).sort(), [id, String(importado)].sort());
    const doFornecedor = aceito(await servico.listar(ator, a, lido({ entidade: "fornecedor" as const, entidade_id: fornecedorA })));
    assert.deepEqual(doFornecedor.map(({ id: x }) => x), [id]);
    assert.equal((await dono.query("SELECT 1 FROM documento_vinculo WHERE documento_id = $1", [id])).rowCount, 2);
    assert.deepEqual(await falha(servico.urlDeLeitura(ator, a, lido(String(importado)))), [409, "Arquivo sem cópia disponível para abrir."]);

    const curto = Buffer.from(`curto ${run}`);
    const divergente = aceito(await servico.registrar(ator, a, lido(novo({ sha256: sha(curto), tamanho_bytes: curto.length + 1, content_type: null }))));
    const putDivergente = await fetch(divergente.upload_url!, { method: "PUT", body: curto });
    assert.equal(putDivergente.status, 200, await putDivergente.text());
    assert.deepEqual(await falha(servico.confirmar(ator, a, lido(divergente.arquivo.id))), [409, "O envio do arquivo ainda não terminou."]);
    assert.equal((await dono.query("SELECT status::text FROM documento WHERE id = $1", [divergente.arquivo.id])).rows[0].status, "na_fila");

    assert.deepEqual(await falha(servico.confirmar(ator, b, lido(id))), [403, "Sem permissão"]);
    assert.deepEqual(await falha(servico.urlDeLeitura(ator, b, lido(id))), [404, "Arquivo não encontrado."]);
    assert.deepEqual(await falha(servico.listar(ator, b, lido({ entidade: "obra" as const, entidade_id: String(obraA) }))), [404, "Registro não encontrado."]);
    assert.deepEqual(await falha(servico.registrar(ator, b, lido(novo({ entidade_id: String(obraB) })))), [403, "Sem permissão"]);
    assert.deepEqual(await falha(servico.listar(ator, a, lido({ entidade: "obra" as const, entidade_id: String(obraB) }))), [404, "Registro não encontrado."]);
    assert.deepEqual(await falha(servico.registrar(ator, a, lido(novo({ sha256: sha(Buffer.from(run)), entidade_id: String(obraB) })))),
      [404, "Registro não encontrado para vincular o arquivo."]);
    assert.deepEqual(await falha(servico.listar(ator, a, lido({ entidade: "obra" as const, entidade_id: "9223372036854775807" }))), [404, "Registro não encontrado."]);

    // O mesmo conteúdo pertence independentemente a duas empresas.
    await dono.query("UPDATE membro SET grupo_id = $1 WHERE empresa_id = $2 AND usuario_id = $3",
      [await grupo("admin"), b, usuarioId]);
    const criadoB = aceito(await servico.registrar(ator, b, lido(novo({ entidade_id: String(obraB) }))));
    assert.equal(criadoB.ja_existia, false);
    assert.notEqual(criadoB.arquivo.id, id);
    assert.equal(criadoB.arquivo.s3_key, `empresas/${b}/arquivos/${sha(conteudo)}.pdf`);
    const repetidoB = aceito(await servico.registrar(ator, b, lido(novo({ entidade_id: String(obraB) }))));
    assert.equal(repetidoB.ja_existia, true);
    assert.equal(repetidoB.arquivo.id, criadoB.arquivo.id);
    await assert.rejects(dono.query(`
      INSERT INTO documento (empresa_id, obra_id, nome_arquivo, s3_key, sha256, status)
      VALUES ($1, $2, 'duplicado.pdf', $3, $4, 'na_fila')
    `, [b, obraB, `duplicado/${run}.pdf`, sha(conteudo)]),
    { code: "23505", constraint: "uq_documento_empresa_sha256" });
    assert.deepEqual(await falha(servico.urlDeLeitura(ator, a, lido(criadoB.arquivo.id))), [404, "Arquivo não encontrado."]);
  });
