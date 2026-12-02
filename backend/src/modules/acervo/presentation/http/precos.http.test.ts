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
import { FornecedoresService } from "../../application/fornecedores.service";
import { PrecosService } from "../../application/precos.service";
import { FornecedoresController } from "./fornecedores.controller";
import { PrecosController } from "./precos.controller";

type Chamada = { metodo: string; argumentos: unknown[] };

const ATOR = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;
const EMPRESA = "0a1b2c3d-0000-4000-8000-00000000000a";

async function subir(servicos: { precos?: Partial<PrecosService>; fornecedores?: Partial<FornecedoresService> }) {
  const chamadas: Chamada[] = [];
  const espiao = <T extends object>(base: Partial<T>, metodos: string[]) => Object.fromEntries(metodos.map((metodo) => [
    metodo, async (...argumentos: unknown[]) => {
      chamadas.push({ metodo, argumentos: argumentos.slice(2) });
      const resposta = (base as Record<string, unknown>)[metodo];
      return typeof resposta === "function" ? (resposta as (...a: unknown[]) => unknown)(...argumentos) : resposta;
    },
  ])) as T;

  @Module({
    controllers: [PrecosController, FornecedoresController],
    providers: [
      { provide: EmpresaService, useValue: { autenticar: async () => ATOR } },
      { provide: PrecosService, useValue: espiao<PrecosService>(servicos.precos ?? {}, ["listar", "detalhar", "revisar"]) },
      { provide: FornecedoresService, useValue: espiao<FornecedoresService>(servicos.fornecedores ?? {}, ["listar", "detalhar", "criar"]) },
    ],
  })
  class ModuloDeTeste {}

  const app = await NestFactory.create<NestExpressApplication>(ModuloDeTeste, { logger: false, abortOnError: false, bodyParser: false });
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  const chamar = async (metodo: string, caminho: string, corpo?: unknown, cabecalhos: Record<string, string> = {}) => {
    const resposta = await fetch(`${base}${caminho}`, {
      method: metodo, headers: { "Content-Type": "application/json", ...cabecalhos },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return { status: resposta.status, texto: await resposta.text() };
  };
  return { app, chamadas, chamar };
}

const corpo = (resposta: { texto: string }) => JSON.parse(resposta.texto) as { detail: unknown };

test("GET /precos repassa filtros validados e usa os padrões do legado", async (t) => {
  const { app, chamadas, chamar } = await subir({ precos: { listar: (async () => ({ total: 0, itens: [] })) as never } });
  t.after(() => app.close());
  assert.equal((await chamar("GET", "/precos", undefined, { "X-Empresa-Id": EMPRESA.toUpperCase() })).status, 200);
  assert.equal((await chamar("GET", "/precos?busca=a&busca=aço&categoria=material&limite=20&deslocamento=5")).status, 200);
  assert.deepEqual(chamadas.map((c) => c.argumentos), [
    [{ busca: undefined, limite: 100, deslocamento: 0, categoria: undefined }],
    [{ busca: "aço", limite: 20, deslocamento: 5, categoria: "material" }],
  ]);
  assert.equal(chamadas[0].argumentos.length, 1);
});

test("GET /precos recusa limites fora da faixa com 422 sem chegar ao serviço", async (t) => {
  const { app, chamadas, chamar } = await subir({});
  t.after(() => app.close());
  for (const consulta of ["limite=0", "limite=501", "limite=x", "deslocamento=-1", "deslocamento=1000001",
    `busca=${"a".repeat(121)}`, `categoria=${"a".repeat(41)}`]) {
    const resposta = await chamar("GET", `/precos?${consulta}`);
    assert.equal(resposta.status, 422, consulta);
    const [erro] = corpo(resposta).detail as { loc: string[] }[];
    assert.equal(erro.loc[0], "query", consulta);
  }
  assert.deepEqual(chamadas, []);
});

test("GET /precos/{id} repassa o id como texto inteiro e recusa ids inválidos", async (t) => {
  const { app, chamadas, chamar } = await subir({ precos: { detalhar: (async () => ({ id: 1 })) as never } });
  t.after(() => app.close());
  assert.equal((await chamar("GET", "/precos/9223372036854775807")).status, 200);
  assert.deepEqual(chamadas[0].argumentos, ["9223372036854775807"]);
  for (const id of ["0", "-1", "abc", "9223372036854775808", "1.5"]) {
    const resposta = await chamar("GET", `/precos/${id}`);
    assert.equal(resposta.status, 422, id);
  }
});

test("erros de acesso viram {detail} com o status do serviço", async (t) => {
  const { app, chamar } = await subir({ precos: { detalhar: (async () => { throw new ErroAcesso(404, "Preço não encontrado."); }) as never } });
  t.after(() => app.close());
  const resposta = await chamar("GET", "/precos/5");
  assert.equal(resposta.status, 404);
  assert.deepEqual(corpo(resposta), { detail: "Preço não encontrado." });
});

test("POST /precos/{id}/revisao responde 200, normaliza o corpo e traduz a recusa em 422 com detail texto", async (t) => {
  let resultado: object = { preco: { id: 5 } };
  const { app, chamadas, chamar } = await subir({ precos: { revisar: (async () => resultado) as never } });
  t.after(() => app.close());
  const ok = await chamar("POST", "/precos/5/revisao", {
    acao: "corrigir", justificativa: "  Conferido na nota  ",
    correcao: { descricao: "  Cimento  ", preco_unitario: 12.5, unidade: null },
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(corpo(ok), { id: 5 } as never);
  const revisao = chamadas[0].argumentos[1] as { justificativa: string; correcao: Record<string, unknown> };
  assert.equal(revisao.justificativa, "Conferido na nota");
  assert.equal(revisao.correcao.descricao, "Cimento");
  assert.equal(revisao.correcao.preco_unitario, "12.5");
  assert.equal(revisao.correcao.unidade, null);

  resultado = { invalida: "Informe a justificativa para corrigir ou rejeitar." };
  const recusada = await chamar("POST", "/precos/5/revisao", { acao: "rejeitar" });
  assert.equal(recusada.status, 422);
  assert.deepEqual(corpo(recusada), { detail: "Informe a justificativa para corrigir ou rejeitar." });
});

test("POST /precos/{id}/revisao valida o corpo", async (t) => {
  const { app, chamadas, chamar } = await subir({});
  t.after(() => app.close());
  const casos: [unknown, string][] = [
    [{}, "acao"], [{ acao: "apagar" }, "acao"], [{ acao: "aprovar", justificativa: "abc" }, "justificativa"],
    [{ acao: "aprovar", justificativa: "x".repeat(501) }, "justificativa"],
    [{ acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: -1 } }, "preco_unitario"],
    [{ acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: 1e13 } }, "preco_unitario"],
    [{ acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: "abc" } }, "preco_unitario"],
    [{ acao: "corrigir", justificativa: "Conferido", correcao: { descricao: "   " } }, "descricao"],
    [{ acao: "corrigir", justificativa: "Conferido", correcao: { unidade: "x".repeat(21) } }, "unidade"],
  ];
  for (const [pedido, campo] of casos) {
    const resposta = await chamar("POST", "/precos/5/revisao", pedido);
    assert.equal(resposta.status, 422, JSON.stringify(pedido));
    assert.ok((corpo(resposta).detail as { loc: string[] }[]).some(({ loc }) => loc.includes(campo)), JSON.stringify(pedido));
  }
  assert.deepEqual(chamadas, []);
});

test("preço unitário aceita texto decimal e preserva o texto informado", async (t) => {
  const { app, chamadas, chamar } = await subir({ precos: { revisar: (async () => ({ preco: {} })) as never } });
  t.after(() => app.close());
  for (const preco of ["8.1250", 0, "9999999999999.9999"]) {
    const resposta = await chamar("POST", "/precos/5/revisao", { acao: "corrigir", justificativa: "Conferido", correcao: { preco_unitario: preco } });
    assert.equal(resposta.status, 200, String(preco));
  }
  assert.deepEqual(chamadas.map((c) => (c.argumentos[1] as { correcao: { preco_unitario: string } }).correcao.preco_unitario),
    ["8.1250", "0", "9999999999999.9999"]);
});

test("GET /fornecedores/{id} normaliza o UUID e recusa texto que não é UUID", async (t) => {
  const { app, chamadas, chamar } = await subir({ fornecedores: { detalhar: (async () => ({ id: "f" })) as never } });
  t.after(() => app.close());
  assert.equal((await chamar("GET", "/fornecedores/763C42AA-7B26-4BEA-BD65-C1BE5D4813C6")).status, 200);
  assert.deepEqual(chamadas[0].argumentos, ["763c42aa-7b26-4bea-bd65-c1be5d4813c6"]);
  const invalido = await chamar("GET", "/fornecedores/xyz");
  assert.equal(invalido.status, 422);
  assert.deepEqual((corpo(invalido).detail as { loc: string[]; type: string }[])[0], {
    type: "uuid_parsing", loc: ["path", "fornecedor_id"], input: "xyz",
    msg: "Input should be a valid UUID, invalid character: found `x` at 0",
    ctx: { error: "invalid character: found `x` at 0" },
  });
  assert.equal(chamadas.length, 1);
});

test("POST /fornecedores responde 201 com o corpo aparado e mapeia CNPJ inválido para 422 e duplicado para 409", async (t) => {
  let resultado: () => Promise<object> = async () => ({ fornecedor: { id: "f" } });
  const { app, chamadas, chamar } = await subir({ fornecedores: { criar: (() => resultado()) as never } });
  t.after(() => app.close());
  const criado = await chamar("POST", "/fornecedores", { razao_social: "  Aço Ltda ", cnpj: "11.222.333/0001-81", uf: "MG", email: "a@b.co", cidade: null });
  assert.equal(criado.status, 201);
  assert.deepEqual(corpo(criado), { id: "f" } as never);
  assert.deepEqual(JSON.parse(JSON.stringify(chamadas[0].argumentos[0])), { razao_social: "Aço Ltda", cnpj: "11.222.333/0001-81", uf: "MG", email: "a@b.co", cidade: null });

  resultado = async () => ({ invalido: "CNPJ inválido: confira os dígitos." });
  const invalido = await chamar("POST", "/fornecedores", { razao_social: "Aço Ltda", cnpj: "1" });
  assert.equal(invalido.status, 422);
  assert.deepEqual(corpo(invalido), { detail: "CNPJ inválido: confira os dígitos." });

  resultado = async () => { throw new ErroAcesso(409, "Já existe um fornecedor com este CNPJ."); };
  const duplicado = await chamar("POST", "/fornecedores", { razao_social: "Aço Ltda", cnpj: "11222333000181" });
  assert.equal(duplicado.status, 409);
  assert.deepEqual(corpo(duplicado), { detail: "Já existe um fornecedor com este CNPJ." });
});

test("POST /fornecedores valida os campos do legado", async (t) => {
  const { app, chamadas, chamar } = await subir({});
  t.after(() => app.close());
  const casos: [unknown, string][] = [
    [{}, "razao_social"], [{ razao_social: "x" }, "razao_social"], [{ razao_social: 12 }, "razao_social"],
    [{ razao_social: "x".repeat(201) }, "razao_social"], [{ razao_social: "Aço", cnpj: "1".repeat(19) }, "cnpj"],
    [{ razao_social: "Aço", email: "semarroba" }, "email"], [{ razao_social: "Aço", uf: "XX" }, "uf"],
    [{ razao_social: "Aço", telefone: "1".repeat(31) }, "telefone"], [{ razao_social: "Aço", contato: "c".repeat(121) }, "contato"],
  ];
  for (const [pedido, campo] of casos) {
    const resposta = await chamar("POST", "/fornecedores", pedido);
    assert.equal(resposta.status, 422, JSON.stringify(pedido));
    assert.ok((corpo(resposta).detail as { loc: string[] }[]).some(({ loc }) => loc.join(".") === `body.${campo}`), JSON.stringify(pedido));
  }
  assert.deepEqual(chamadas, []);
});
