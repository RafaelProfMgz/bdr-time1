import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { EmpresaService, type Ator } from "../../../empresa/application/empresa.service";
import { ErroAcesso } from "../../../empresa/domain/acesso";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation } from "../../../../infra/http/http";
import { RevisaoLoteService } from "../../application/revisao-lote.service";
import { RevisaoLoteController } from "./revisao-lote.controller";

type Chamada = { metodo: string; argumentos: unknown[] };

const ATOR = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;
const EMPRESA = "0a1b2c3d-0000-4000-8000-00000000000a";

async function subir(servico: Partial<RevisaoLoteService>, autenticar: () => Promise<Ator> = async () => ATOR) {
  const chamadas: Chamada[] = [];
  const espiao = Object.fromEntries(["listar", "detalhar", "aprovar"].map((metodo) => [
    metodo, async (...argumentos: unknown[]) => {
      chamadas.push({ metodo, argumentos: argumentos.slice(2) });
      const resposta = (servico as Record<string, unknown>)[metodo];
      return typeof resposta === "function" ? (resposta as (...a: unknown[]) => unknown)(...argumentos) : resposta;
    },
  ]));

  @Module({
    controllers: [RevisaoLoteController],
    providers: [
      { provide: EmpresaService, useValue: { autenticar } },
      { provide: RevisaoLoteService, useValue: espiao },
    ],
  })
  class ModuloDeTeste {}

  const app = await NestFactory.create<NestExpressApplication>(ModuloDeTeste, { logger: false, abortOnError: false, bodyParser: false });
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  const chamar = async (metodo: string, caminho: string, corpo?: unknown) => {
    const resposta = await fetch(`${base}${caminho}`, {
      method: metodo, headers: { "Content-Type": "application/json", "X-Empresa-Id": EMPRESA },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return { status: resposta.status, texto: await resposta.text() };
  };
  return { app, chamadas, chamar };
}

const corpo = (resposta: { texto: string }) => JSON.parse(resposta.texto) as { detail: unknown };

test("GET /revisao/abas repassa filtros validados e usa 50 por página por padrão", async (t) => {
  const { app, chamadas, chamar } = await subir({ listar: (async () => ({ total: 0, itens: [] })) as never });
  t.after(() => app.close());
  assert.equal((await chamar("GET", "/revisao/abas")).status, 200);
  assert.equal((await chamar("GET", "/revisao/abas?busca=orc&limite=10&deslocamento=20")).status, 200);
  assert.deepEqual(chamadas.map((c) => c.argumentos), [
    [{ busca: undefined, limite: 50, deslocamento: 0 }],
    [{ busca: "orc", limite: 10, deslocamento: 20 }],
  ]);
  for (const consulta of ["limite=0", "limite=501", "deslocamento=-1", `busca=${"a".repeat(121)}`]) {
    assert.equal((await chamar("GET", `/revisao/abas?${consulta}`)).status, 422, consulta);
  }
});

test("GET da aba decodifica o nome e valida o documento antes de chegar ao serviço", async (t) => {
  const { app, chamadas, chamar } = await subir({ detalhar: (async () => ({ resumo: {} })) as never });
  t.after(() => app.close());
  assert.equal((await chamar("GET", `/revisao/documentos/7/abas/${encodeURIComponent("Orçamento 2026")}`)).status, 200);
  assert.deepEqual(chamadas[0].argumentos, [{ documentoId: 7, aba: "Orçamento 2026" }]);
  for (const caminho of ["/revisao/documentos/0/abas/A", "/revisao/documentos/x/abas/A", "/revisao/documentos/2147483648/abas/A",
    `/revisao/documentos/1/abas/${"a".repeat(121)}`]) {
    const resposta = await chamar("GET", caminho);
    assert.equal(resposta.status, 422, caminho);
    assert.equal((corpo(resposta).detail as { loc: string[] }[])[0].loc[0], "path", caminho);
  }
  assert.equal(chamadas.length, 1);
});

test("GET da aba devolve o 404 do serviço no formato {detail}", async (t) => {
  const { app, chamar } = await subir({ detalhar: (async () => { throw new ErroAcesso(404, "Aba não encontrada."); }) as never });
  t.after(() => app.close());
  const resposta = await chamar("GET", "/revisao/documentos/7/abas/A");
  assert.equal(resposta.status, 404);
  assert.deepEqual(corpo(resposta), { detail: "Aba não encontrada." });
});

test("POST de aprovação responde 200, usa os padrões e repassa o pedido", async (t) => {
  const resultado = { documento_id: 7, aba: "A", aprovadas: 3, ignoradas_com_alerta: 1 };
  const { app, chamadas, chamar } = await subir({ aprovar: (async () => ({ resultado })) as never });
  t.after(() => app.close());
  const semCorpo = await chamar("POST", "/revisao/documentos/7/abas/A/aprovacao", {});
  assert.equal(semCorpo.status, 200);
  assert.deepEqual(JSON.parse(semCorpo.texto), resultado);
  await chamar("POST", "/revisao/documentos/7/abas/A/aprovacao", { incluir_alertas: true, justificativa: "  Conferi tudo  " });
  assert.deepEqual(chamadas.map((c) => c.argumentos), [
    [{ documentoId: 7, aba: "A", incluirAlertas: false, justificativa: undefined }],
    [{ documentoId: 7, aba: "A", incluirAlertas: true, justificativa: "Conferi tudo" }],
  ]);
});

test("POST de aprovação recusa corpo inválido e justificativa ausente com 422", async (t) => {
  const { app, chamadas, chamar } = await subir({
    aprovar: (async () => ({ invalida: "Informe a justificativa para aprovar também as linhas com alerta." })) as never,
  });
  t.after(() => app.close());
  for (const invalido of [{ incluir_alertas: "talvez" }, { justificativa: "abc" }, { justificativa: "a".repeat(501) }]) {
    assert.equal((await chamar("POST", "/revisao/documentos/7/abas/A/aprovacao", invalido)).status, 422, JSON.stringify(invalido));
  }
  assert.equal(chamadas.length, 0);
  const resposta = await chamar("POST", "/revisao/documentos/7/abas/A/aprovacao", { incluir_alertas: true });
  assert.equal(resposta.status, 422);
  assert.deepEqual(corpo(resposta), { detail: "Informe a justificativa para aprovar também as linhas com alerta." });
});

test("revisão em lote: sem token é 401 e sem insumo:gerenciar é 403, nas três rotas, sem chegar a aprovar nada", async (t) => {
  const semToken = await subir({}, async () => { throw new ErroAcesso(401, "Não autenticado"); });
  t.after(() => semToken.app.close());
  const negar = (async () => { throw new ErroAcesso(403, "Sem permissão"); }) as never;
  const semPermissao = await subir({ listar: negar, detalhar: negar, aprovar: negar });
  t.after(() => semPermissao.app.close());
  const rotas: [string, string, unknown?][] = [
    ["GET", "/revisao/abas"], ["GET", "/revisao/documentos/7/abas/A"], ["POST", "/revisao/documentos/7/abas/A/aprovacao", {}],
  ];
  for (const [metodo, caminho, dados] of rotas) {
    const r401 = await semToken.chamar(metodo, caminho, dados);
    assert.deepEqual([r401.status, corpo(r401)], [401, { detail: "Não autenticado" }], caminho);
    const r403 = await semPermissao.chamar(metodo, caminho, dados);
    assert.deepEqual([r403.status, corpo(r403)], [403, { detail: "Sem permissão" }], caminho);
  }
  assert.equal(semToken.chamadas.length, 0);
});
