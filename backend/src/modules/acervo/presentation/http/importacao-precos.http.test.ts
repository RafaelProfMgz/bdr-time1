import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { EmpresaService, type Ator } from "../../../empresa/application/empresa.service";
import { ErroAcesso } from "../../../empresa/domain/acesso";
import { AcessoPostgres } from "../../../empresa/infra/acesso-postgres";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation } from "../../../../infra/http/http";
import { ImportacaoPrecosService } from "../../application/importacao-precos.service";
import { ArquivoRecusado } from "../../domain/importacao/planilha";
import { ImportacaoPrecosController } from "./importacao-precos.controller";

const ATOR = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;
const EMPRESA = "0a1b2c3d-0000-4000-8000-00000000000a";
const LOTE = "0a1b2c3d-0000-4000-8000-0000000000b1";
const FORNECEDOR = "0a1b2c3d-0000-4000-8000-0000000000f1";
const METODOS = ["lerArquivo", "criar", "detalhar", "definirParametros", "editarLinha", "confirmar"] as const;

interface Opcoes {
  servico?: Partial<Record<(typeof METODOS)[number], (...args: unknown[]) => unknown>>;
  autenticar?: () => Promise<Ator>;
  negadas?: string[];
}

async function subir({ servico = {}, autenticar = async () => ATOR, negadas = [] }: Opcoes = {}) {
  const chamadas: { metodo: string; argumentos: unknown[] }[] = [];
  const espiao = Object.fromEntries(METODOS.map((metodo) => [metodo, async (...argumentos: unknown[]) => {
    chamadas.push({ metodo, argumentos: argumentos.slice(2) });
    return servico[metodo]?.(...argumentos) ?? { lote: { id: LOTE } };
  }]));
  const autorizar = async (_tx: unknown, _ator: unknown, _empresa: unknown, permissao: string) =>
    negadas.includes(permissao) ? { erro: new ErroAcesso(403, "Sem permissão") } : { empresa: { id: EMPRESA } };

  @Module({
    controllers: [ImportacaoPrecosController],
    providers: [
      { provide: EmpresaService, useValue: { autenticar, autorizar } },
      { provide: AcessoPostgres, useValue: { transacaoComCliente: (executar: (tx: object) => unknown) => executar({}) } },
      { provide: ImportacaoPrecosService, useValue: espiao },
    ],
  })
  class ModuloDeTeste {}

  const app = await NestFactory.create<NestExpressApplication>(ModuloDeTeste, { logger: false, abortOnError: false, bodyParser: false });
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/precos/importacoes`;
  const chamar = async (metodo: string, caminho: string, corpo?: FormData | object) => {
    const multipart = corpo instanceof FormData;
    const resposta = await fetch(`${base}${caminho}`, {
      method: metodo,
      headers: { "X-Empresa-Id": EMPRESA, ...(corpo && !multipart && { "Content-Type": "application/json" }) },
      body: corpo === undefined ? undefined : multipart ? corpo : JSON.stringify(corpo),
    });
    const texto = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await resposta.arrayBuffer());
    return { status: resposta.status, texto, json: () => JSON.parse(texto) as { detail: unknown }, cabecalhos: resposta.headers };
  };
  return { app, chamadas, chamar };
}

function formulario(campos: Record<string, string> = { modo: "referencia" }, arquivo: Buffer | null = Buffer.from("Descrição;Preço\nCimento;10\n")) {
  const dados = new FormData();
  if (arquivo) dados.append("arquivo", new Blob([new Uint8Array(arquivo)]), "precos.csv");
  for (const [chave, valor] of Object.entries(campos)) dados.append(chave, valor);
  return dados;
}

const locs = (resposta: { json: () => { detail: unknown } }) => (resposta.json().detail as { loc: unknown[] }[]).map((d) => d.loc);

test("modelo por modo: CSV com BOM e os cabeçalhos do modo; modo ausente ou inválido é 422", async (t) => {
  const { app, chamar } = await subir();
  t.after(() => app.close());
  const historico = await chamar("GET", "/modelo?modo=referencia");
  assert.equal(historico.status, 200);
  assert.match(historico.cabecalhos.get("content-disposition") ?? "", /modelo-precos-referencia\.csv/);
  assert.equal(historico.texto, "\uFEFFDescrição;Unidade;Preço unitário;Categoria;Centro de custo;Quantidade;Referência;Moeda\r\n");
  const fornecedor = await chamar("GET", "/modelo?modo=fornecedor");
  assert.equal(fornecedor.texto,
    "\uFEFFCódigo do insumo;Descrição;Unidade;Preço unitário;Categoria;Fornecedor;Código no fornecedor;Vigente desde;Moeda\r\n");
  assert.deepEqual(locs(await chamar("GET", "/modelo")), [["query", "modo"]]);
  assert.deepEqual(locs(await chamar("GET", "/modelo?modo=outro")), [["query", "modo"]]);
});

test("leitura e criação exigem o modo e repassam arquivo, opções e mapeamento", async (t) => {
  let criado = true;
  const { app, chamadas, chamar } = await subir({ servico: { criar: () => ({ lote: { id: LOTE }, criado }) } });
  t.after(() => app.close());
  assert.equal((await chamar("POST", "/leitura", formulario({ modo: "fornecedor", separador: ";" }))).status, 200);
  assert.deepEqual(chamadas[0].argumentos[0], "fornecedor");
  assert.deepEqual(chamadas[0].argumentos[2], { separador: ";" });
  assert.deepEqual(locs(await chamar("POST", "/leitura", formulario({}))), [["body", "modo"]]);
  const novo = await chamar("POST", "", formulario({ modo: "referencia", mapeamento: JSON.stringify({ descricao: 0, preco_unitario: 1 }) }));
  assert.deepEqual([novo.status, novo.json()], [201, { id: LOTE }]);
  assert.deepEqual(chamadas.at(-1)!.argumentos.slice(0, 1), ["referencia"]);
  assert.deepEqual(chamadas.at(-1)!.argumentos[3], { descricao: 0, preco_unitario: 1 });
  criado = false;
  assert.equal((await chamar("POST", "", formulario())).status, 200);
});

test("arquivo recusado volta 422 com a mensagem em texto", async (t) => {
  const { app, chamar } = await subir({ servico: { lerArquivo: () => { throw new ArquivoRecusado("Arquivo corrompido."); } } });
  t.after(() => app.close());
  const recusado = await chamar("POST", "/leitura", formulario());
  assert.deepEqual([recusado.status, recusado.json()], [422, { detail: "Arquivo corrompido." }]);
});

test("parâmetros do lote: valida convenção, moeda, fornecedor, data e categorias", async (t) => {
  const { app, chamadas, chamar } = await subir({
    servico: { definirParametros: (...a) => (a[3] as { moeda?: string }).moeda === "BRL" && (a[3] as { vigente_desde?: string }).vigente_desde === "2026-02-30"
      ? { invalido: "A vigência do lote deve ser uma data válida (AAAA-MM-DD)." } : { lote: { id: LOTE } } },
  });
  t.after(() => app.close());
  const ok = await chamar("PATCH", `/${LOTE}`, { convencao_decimal: "virgula", moeda: "BRL", fornecedor_id: FORNECEDOR, categorias: { "mao de obra": "mao_de_obra", x: null } });
  assert.equal(ok.status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(chamadas[0].argumentos[1])), { convencao_decimal: "virgula", moeda: "BRL", fornecedor_id: FORNECEDOR, categorias: { "mao de obra": "mao_de_obra", x: null } });
  for (const corpo of [{ convencao_decimal: "espaco" }, { moeda: "USD" }, { fornecedor_id: "x" }, { vigente_desde: "01/02/2026" }, { categorias: { a: 1 } }]) {
    assert.equal((await chamar("PATCH", `/${LOTE}`, corpo)).status, 422, JSON.stringify(corpo));
  }
  const invalida = await chamar("PATCH", `/${LOTE}`, { moeda: "BRL", vigente_desde: "2026-02-30" });
  assert.deepEqual([invalida.status, invalida.json()], [422, { detail: "A vigência do lote deve ser uma data válida (AAAA-MM-DD)." }]);
});

test("edição da linha: repassa decisões validadas e só campos conhecidos", async (t) => {
  const { app, chamadas, chamar } = await subir();
  t.after(() => app.close());
  const ok = await chamar("PATCH", `/${LOTE}/linhas/2`, {
    valores: { preco_unitario: "12,30", desconhecido: "x" }, conferido: true, insumo: "novo", fornecedor_id: FORNECEDOR.toUpperCase(),
    acao: "substituir", justificativa: "  Tabela corrigida  ",
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(chamadas[0].argumentos, [LOTE, 2, {
    valores: { preco_unitario: "12,30" }, excluida: undefined, conferido: true, insumo: "novo", fornecedor_id: FORNECEDOR,
    acao: "substituir", justificativa: "Tabela corrigida",
  }]);
  for (const corpo of [{ insumo: "qualquer" }, { acao: "apagar" }, { conferido: "sim" }, { justificativa: "abc" }, { fornecedor_id: "1" }]) {
    assert.equal((await chamar("PATCH", `/${LOTE}/linhas/2`, corpo)).status, 422, JSON.stringify(corpo));
  }
  assert.equal(chamadas.length, 1);
});

test("confirmação: 409 com pendências por linha e do lote", async (t) => {
  const { app, chamar } = await subir({
    servico: { confirmar: () => ({ pendencias: [
      { numero: null, campo: "moeda", mensagem: "Confirme que os valores da tabela estão em reais (BRL)." },
      { numero: 4, campo: "preco_unitario", mensagem: "Linha 4: preço unitário não informado; uma célula vazia não vira zero." },
    ] }) },
  });
  t.after(() => app.close());
  const conflito = await chamar("POST", `/${LOTE}/confirmar`);
  assert.equal(conflito.status, 409);
  assert.deepEqual(locs(conflito), [["parametros", "moeda"], ["linhas", 4, "preco_unitario"]]);
});

test("sem token é 401; sem insumo:gerenciar ou sem preco:ver é 403 antes de ler o arquivo", async (t) => {
  const semToken = await subir({ autenticar: async () => { throw new ErroAcesso(401, "Não autenticado"); } });
  t.after(() => semToken.app.close());
  const negar = () => { throw new ErroAcesso(403, "Sem permissão"); };
  const servico = { detalhar: negar, definirParametros: negar, editarLinha: negar, confirmar: negar };
  const semGerenciar = await subir({ negadas: ["insumo:gerenciar"], servico });
  const semVer = await subir({ negadas: ["preco:ver"], servico });
  t.after(() => semGerenciar.app.close());
  t.after(() => semVer.app.close());
  const rotas: [string, string, (() => FormData | object | undefined)][] = [
    ["GET", "/modelo?modo=referencia", () => undefined], ["POST", "/leitura", () => formulario()], ["POST", "", () => formulario()],
    ["GET", `/${LOTE}`, () => undefined], ["PATCH", `/${LOTE}`, () => ({ moeda: "BRL" })],
    ["PATCH", `/${LOTE}/linhas/2`, () => ({ excluida: true })], ["POST", `/${LOTE}/confirmar`, () => undefined],
  ];
  for (const [metodo, caminho, corpo] of rotas) {
    const r401 = await semToken.chamar(metodo, caminho, corpo());
    assert.deepEqual([r401.status, r401.json()], [401, { detail: "Não autenticado" }], `${metodo} ${caminho}`);
    for (const sem of [semGerenciar, semVer]) {
      const r403 = await sem.chamar(metodo, caminho, corpo());
      assert.deepEqual([r403.status, r403.json()], [403, { detail: "Sem permissão" }], `${metodo} ${caminho}`);
    }
  }
  assert.equal(semToken.chamadas.length, 0);
  for (const sem of [semGerenciar, semVer]) {
    assert.deepEqual(sem.chamadas.map((c) => c.metodo), ["detalhar", "definirParametros", "editarLinha", "confirmar"]);
  }
});
