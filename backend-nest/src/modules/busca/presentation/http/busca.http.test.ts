import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { Module, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { ErroAcesso } from "../../../empresa/domain/acesso";
import { FastApiExceptionFilter, legacyValidation } from "../../../../infra/http/http";
import { BuscaService } from "../../application/busca.service";
import { ATOR, DadosFalsos, MeiliFalso } from "../../application/dobles";
import { BuscaController } from "./busca.controller";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PERMISSOES = {
  [A]: ["projeto:ver", "orcamento:ver", "insumo:ver"],
  [B]: ["projeto:ver"],
};

async function subir(meili: MeiliFalso, dados: DadosFalsos) {
  @Module({
    controllers: [BuscaController],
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
      { provide: BuscaService, useValue: new BuscaService(meili, dados) },
    ],
  })
  class Teste {}
  const app: INestApplication = await NestFactory.create(Teste, { logger: false, abortOnError: false });
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const { port } = app.getHttpServer().address() as AddressInfo;
  const chamar = async (caminho: string, cabecalhos: Record<string, string> = { Authorization: "Bearer valido", "X-Empresa-Id": A }) => {
    const resposta = await fetch(`http://127.0.0.1:${port}${caminho}`, { headers: cabecalhos });
    return { status: resposta.status, corpo: await resposta.json() as unknown, cabecalhos: resposta.headers };
  };
  return { app, chamar };
}

const item = (id: number, empresa: string) => ({
  id: String(id), obra_id: 1, obra_nome: "Obra", documento_id: 2, nome_arquivo: "a.xlsx", revisao: null, aba: "Aba", linha: 3,
  descricao: "concreto", unidade: "m³", quantidade: "10.0000", insumo_id: null, insumo_codigo: null, insumo_nome: null, empresa,
});

test("HTTP: itens devolve a resposta do legado, isola por empresa e traduz as falhas", async (t) => {
  const meili = new MeiliFalso({ itens: [{ id: 1, empresa_id: A, descricao: "concreto" }, { id: 2, empresa_id: B, descricao: "concreto" }] });
  const dados = new DadosFalsos({ itens: [item(1, A), item(2, B)] }, PERMISSOES);
  const { app, chamar } = await subir(meili, dados);
  t.after(() => app.close());

  const ok = await chamar("/busca/itens?q=concreto");
  assert.equal(ok.status, 200);
  assert.deepEqual((ok.corpo as { itens: { id: string }[] }).itens.map(({ id }) => id), ["1"]);
  assert.deepEqual(Object.keys(ok.corpo as object), ["itens", "proximo_offset", "fator_faixa", "fornecedores"]);

  const deB = await chamar("/busca/itens?q=concreto", { Authorization: "Bearer valido", "X-Empresa-Id": B });
  assert.deepEqual((deB.corpo as { itens: { id: string }[] }).itens.map(({ id }) => id), ["2"]);

  const semToken = await chamar("/busca/itens?q=concreto", {});
  assert.equal(semToken.status, 401);
  assert.equal(semToken.cabecalhos.get("www-authenticate"), "Bearer");

  const semEmpresa = await chamar("/busca/itens?q=x", { Authorization: "Bearer valido", "X-Empresa-Id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc" });
  assert.deepEqual([semEmpresa.status, semEmpresa.corpo], [403, { detail: "Você não tem acesso a esta empresa" }]);

  const semInsumo = await chamar("/busca/itens?q=x&fornecedor=gerdau", { Authorization: "Bearer valido", "X-Empresa-Id": B });
  assert.deepEqual([semInsumo.status, semInsumo.corpo], [403, { detail: "Sem permissão para consultar insumos" }]);

  const invalida = await chamar("/busca/itens?limite=0");
  assert.equal(invalida.status, 422);
  assert.deepEqual((invalida.corpo as { detail: { loc: string[] }[] }).detail.map(({ loc }) => loc), [["query", "q"], ["query", "limite"]]);
});

test("HTTP: Meilisearch fora do ar responde 503 com detail em todas as rotas", async (t) => {
  const meili = new MeiliFalso();
  meili.indisponivel = true;
  const { app, chamar } = await subir(meili, new DadosFalsos({}, PERMISSOES));
  t.after(() => app.close());
  for (const caminho of ["itens", "textos", "orcamentos", "historico"]) {
    const resposta = await chamar(`/busca/${caminho}?q=x`);
    assert.deepEqual([resposta.status, resposta.corpo], [503, { detail: "Busca temporariamente indisponível" }], caminho);
  }
});

test("HTTP: cada rota exige a sua permissão", async (t) => {
  const { app, chamar } = await subir(new MeiliFalso({ orcamentos: [], historico: [] }), new DadosFalsos({}, PERMISSOES));
  t.after(() => app.close());
  const comoB = { Authorization: "Bearer valido", "X-Empresa-Id": B };
  assert.equal((await chamar("/busca/orcamentos?q=x", comoB)).status, 403);
  assert.equal((await chamar("/busca/orcamentos?q=x")).status, 200);
  assert.equal((await chamar("/busca/historico?q=x", comoB)).status, 200);
  assert.equal((await chamar("/busca/historico?q=x&incluir_pendentes=true", comoB)).status, 403);
  assert.deepEqual((await chamar("/busca/historico?q=x")).corpo, { total_estimado: 0, registros: [] });
  assert.deepEqual((await chamar("/busca/textos?q=x")).corpo, { textos: [], proximo_offset: null, revisado: false });
});
