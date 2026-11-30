import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation } from "../../../../infra/http/http";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { ErroAcesso } from "../../../empresa/domain/acesso";
import { ArquivosService } from "../../application/arquivos.service";
import { ArmazenamentoFalso, ATOR, BancoFalso } from "../../application/dobles";
import { ArquivosController } from "./arquivos.controller";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SHA = "c".repeat(64);
const GRANDE = "9007199254740993";

async function subir() {
  const banco = new BancoFalso(() => "2026-11-30T12:00:00.123456Z");
  banco.permissoes = { [A]: ["projeto:ver", "projeto:importar"], [B]: ["projeto:ver"] };
  banco.entidade(A, "obra", "7");
  const s3 = new ArmazenamentoFalso();

  @Module({
    controllers: [ArquivosController],
    providers: [
      {
        provide: EmpresaService,
        useValue: {
          autenticar: async (token?: string) => {
            if (token !== "Bearer valido") throw new ErroAcesso(401, "Não autenticado");
            return ATOR;
          },
        },
      },
      { provide: ArquivosService, useValue: new ArquivosService(banco, s3) },
    ],
  })
  class Teste {}
  const app = await NestFactory.create<NestExpressApplication>(Teste, { logger: false, abortOnError: false, bodyParser: false });
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const { port } = app.getHttpServer().address() as AddressInfo;
  const chamar = async (metodo: string, caminho: string, corpo?: unknown, empresa: string | null = A) => {
    const resposta = await fetch(`http://127.0.0.1:${port}${caminho}`, {
      method: metodo,
      headers: {
        Authorization: "Bearer valido", ...(empresa && { "X-Empresa-Id": empresa }),
        ...(corpo !== undefined && { "Content-Type": "application/json" }),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return { status: resposta.status, texto: await resposta.text(), cabecalhos: resposta.headers };
  };
  return { app, banco, s3, chamar };
}

const json = (texto: string) => JSON.parse(texto) as unknown;

test("HTTP: registrar, confirmar, listar e abrir com os formatos e códigos do legado", async (t) => {
  const { app, banco, s3, chamar } = await subir();
  t.after(() => app.close());

  const corpo = { nome_arquivo: "planta.pdf", tamanho_bytes: 10, sha256: SHA, content_type: "application/pdf", entidade: "obra", entidade_id: "7" };
  const criado = await chamar("POST", "/arquivos", corpo);
  assert.equal(criado.status, 201);
  assert.equal(
    criado.texto,
    `{"arquivo":{"id":1,"nome_arquivo":"planta.pdf","extensao":"pdf","tamanho_bytes":10,"disciplina":null,"status":"na_fila",`
    + `"criado_em":"2026-11-30T12:00:00.123456Z"},"upload_url":"https://s3.test/put/empresas/${A}/arquivos/${SHA}.pdf?ct=application/pdf","ja_existia":false}`,
  );

  assert.deepEqual([(await chamar("POST", "/arquivos/1/confirmar")).status, json((await chamar("POST", "/arquivos/1/confirmar")).texto)],
    [409, { detail: "O envio do arquivo ainda não terminou." }]);
  assert.deepEqual([(await chamar("GET", "/arquivos/1/url")).status, json((await chamar("GET", "/arquivos/1/url")).texto)],
    [409, { detail: "Arquivo sem cópia disponível para abrir." }]);

  s3.objetos.set(`empresas/${A}/arquivos/${SHA}.pdf`, 10);
  const confirmado = await chamar("POST", "/arquivos/1/confirmar");
  assert.equal(confirmado.status, 200);
  assert.equal(
    confirmado.texto,
    '{"id":1,"nome_arquivo":"planta.pdf","extensao":"pdf","tamanho_bytes":10,"disciplina":null,"status":"concluido","criado_em":"2026-11-30T12:00:00.123456Z"}',
  );
  assert.equal((await chamar("POST", "/arquivos/1/confirmar")).status, 200);

  const url = await chamar("GET", "/arquivos/1/url");
  assert.deepEqual([url.status, json(url.texto)], [200, { url: `https://s3.test/get/empresas/${A}/arquivos/${SHA}.pdf?exp=300`, expira_em_segundos: 300 }]);

  const lista = await chamar("GET", "/arquivos?entidade=obra&entidade_id=7");
  assert.equal(lista.status, 200);
  assert.deepEqual((json(lista.texto) as { id: number }[]).map(({ id }) => id), [1]);

  const repetido = await chamar("POST", "/arquivos", { ...corpo, nome_arquivo: "outro.pdf" });
  assert.equal(repetido.status, 201);
  assert.deepEqual([(json(repetido.texto) as { ja_existia: boolean; upload_url: unknown }).ja_existia, (json(repetido.texto) as { upload_url: unknown }).upload_url], [true, null]);
  assert.equal(banco.documentos.length, 1);
});

test("HTTP: ids acima de 2^53 chegam ao serviço sem arredondar e saem como inteiros JSON", async (t) => {
  const { app, banco, chamar } = await subir();
  t.after(() => app.close());
  banco.documento(A, { id: GRANDE, tamanho_bytes: GRANDE });
  const resposta = await chamar("POST", `/arquivos/${GRANDE}/confirmar`);
  assert.equal(resposta.status, 200);
  assert.match(resposta.texto, new RegExp(`^\\{"id":${GRANDE},"nome_arquivo":"a.pdf","extensao":"pdf","tamanho_bytes":${GRANDE},`));
  assert.equal((await chamar("POST", "/arquivos/9007199254740992/confirmar")).status, 404);
});

test("HTTP: 401, 403, 404 e 422 no formato {detail}", async (t) => {
  const { app, banco, chamar } = await subir();
  t.after(() => app.close());
  banco.documento(B, { status: "na_fila" });

  const semToken = await fetch(`${(await app.getUrl()).replace("[::1]", "127.0.0.1")}/arquivos?entidade=obra&entidade_id=7`);
  assert.equal(semToken.status, 401);
  assert.equal(semToken.headers.get("www-authenticate"), "Bearer");

  const semPermissao = await chamar("POST", "/arquivos/1/confirmar", undefined, B);
  assert.deepEqual([semPermissao.status, json(semPermissao.texto)], [403, { detail: "Sem permissão" }]);
  const semAcesso = await chamar("GET", "/arquivos?entidade=obra&entidade_id=7", undefined, "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  assert.deepEqual([semAcesso.status, json(semAcesso.texto)], [403, { detail: "Você não tem acesso a esta empresa" }]);

  const deOutra = await chamar("POST", "/arquivos/1/confirmar");
  assert.deepEqual([deOutra.status, json(deOutra.texto)], [404, { detail: "Arquivo não encontrado." }]);
  const entidadeAlheia = await chamar("GET", "/arquivos?entidade=obra&entidade_id=8");
  assert.deepEqual([entidadeAlheia.status, json(entidadeAlheia.texto)], [404, { detail: "Registro não encontrado." }]);
  const vinculoAlheio = await chamar("POST", "/arquivos", { nome_arquivo: "a", tamanho_bytes: 1, sha256: SHA, entidade: "obra", entidade_id: "8" });
  assert.deepEqual([vinculoAlheio.status, json(vinculoAlheio.texto)], [404, { detail: "Registro não encontrado para vincular o arquivo." }]);

  const path = await chamar("GET", "/arquivos/abc/url");
  assert.deepEqual([path.status, json(path.texto)], [422, { detail: [
    { type: "int_parsing", loc: ["path", "documento_id"], msg: "Input should be a valid integer, unable to parse string as an integer", input: "abc" },
  ] }]);
  const query = await chamar("GET", "/arquivos");
  assert.deepEqual([query.status, (json(query.texto) as { detail: unknown[] }).detail.length], [422, 2]);
  const corpo = await chamar("POST", "/arquivos", {});
  assert.equal(corpo.status, 422);
  const semCorpo = await chamar("POST", "/arquivos");
  assert.deepEqual([semCorpo.status, json(semCorpo.texto)], [422, { detail: [{ type: "missing", loc: ["body"], msg: "Field required", input: null }] }]);
  const empresaInvalida = await chamar("GET", "/arquivos?entidade=obra&entidade_id=7", undefined, "x");
  assert.equal(empresaInvalida.status, 422);
});

test("HTTP: permissão vem antes da validação do corpo e do caminho", async (t) => {
  const { app, chamar } = await subir();
  t.after(() => app.close());
  const semPermissao = await chamar("POST", "/arquivos", {}, B);
  assert.deepEqual([semPermissao.status, json(semPermissao.texto)], [403, { detail: "Sem permissão" }]);
});
