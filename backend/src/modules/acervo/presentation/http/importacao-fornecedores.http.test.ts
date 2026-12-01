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
import { ImportacaoFornecedoresService } from "../../application/importacao-fornecedores.service";
import { ArquivoRecusado, TAMANHO_MAXIMO } from "../../domain/importacao/planilha";
import { ImportacaoFornecedoresController } from "./importacao-fornecedores.controller";

const ATOR = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;
const EMPRESA = "0a1b2c3d-0000-4000-8000-00000000000a";
const LOTE = "0a1b2c3d-0000-4000-8000-0000000000b1";
const METODOS = ["lerArquivo", "criar", "detalhar", "editarLinha", "confirmar"] as const;

interface Opcoes {
  servico?: Partial<Record<(typeof METODOS)[number], (...args: unknown[]) => unknown>>;
  autenticar?: () => Promise<Ator>;
  permitido?: boolean;
}

async function subir({ servico = {}, autenticar = async () => ATOR, permitido = true }: Opcoes = {}) {
  const chamadas: { metodo: string; argumentos: unknown[] }[] = [];
  const espiao = Object.fromEntries(METODOS.map((metodo) => [metodo, async (...argumentos: unknown[]) => {
    chamadas.push({ metodo, argumentos: argumentos.slice(2) });
    return servico[metodo]?.(...argumentos) ?? { lote: { id: LOTE } };
  }]));
  const autorizar = async () => permitido ? { empresa: { id: EMPRESA } } : { erro: new ErroAcesso(403, "Sem permissão") };

  @Module({
    controllers: [ImportacaoFornecedoresController],
    providers: [
      { provide: EmpresaService, useValue: { autenticar, autorizar } },
      { provide: AcessoPostgres, useValue: { transacaoComCliente: (executar: (tx: object) => unknown) => executar({}) } },
      { provide: ImportacaoFornecedoresService, useValue: espiao },
    ],
  })
  class ModuloDeTeste {}

  const app = await NestFactory.create<NestExpressApplication>(ModuloDeTeste, { logger: false, abortOnError: false, bodyParser: false });
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/fornecedores/importacoes`;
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

function formulario(campos: Record<string, string> = {}, arquivo: Buffer | null = Buffer.from("Razão social\nExemplo\n"), nome = "f.csv") {
  const dados = new FormData();
  if (arquivo) dados.append("arquivo", new Blob([new Uint8Array(arquivo)]), nome);
  for (const [chave, valor] of Object.entries(campos)) dados.append(chave, valor);
  return dados;
}

test("modelo de importação: CSV com BOM e os cabeçalhos esperados", async (t) => {
  const { app, chamar } = await subir();
  t.after(() => app.close());
  const resposta = await chamar("GET", "/modelo");
  assert.equal(resposta.status, 200);
  assert.match(resposta.cabecalhos.get("content-type") ?? "", /^text\/csv/);
  assert.match(resposta.cabecalhos.get("content-disposition") ?? "", /modelo-fornecedores\.csv/);
  assert.equal(resposta.texto, "\uFEFFRazão social;Nome fantasia;CNPJ;Contato;E-mail;Telefone;Cidade;UF;Ativo\r\n");
});

test("leitura repassa arquivo e opções validadas; campos inválidos voltam 422 juntos", async (t) => {
  const { app, chamadas, chamar } = await subir();
  t.after(() => app.close());
  assert.equal((await chamar("POST", "/leitura", formulario({ aba: "Dados", linha_cabecalho: "3", separador: ";" }))).status, 200);
  const [{ argumentos: [arquivo, opcoes] }] = chamadas;
  assert.equal((arquivo as { nome: string }).nome, "f.csv");
  assert.equal((arquivo as { conteudo: Buffer }).conteudo.toString(), "Razão social\nExemplo\n");
  assert.deepEqual(opcoes, { aba: "Dados", linha_cabecalho: 3, separador: ";" });

  const invalida = await chamar("POST", "/leitura", formulario({ aba: "A".repeat(32), linha_cabecalho: "0", separador: "|" }));
  assert.equal(invalida.status, 422);
  assert.deepEqual((invalida.json().detail as { loc: string[] }[]).map((d) => d.loc), [["body", "aba"], ["body", "linha_cabecalho"], ["body", "separador"]]);
  const semArquivo = await chamar("POST", "/leitura", formulario({}, null));
  assert.deepEqual([semArquivo.status, (semArquivo.json().detail as { loc: string[] }[])[0].loc], [422, ["body", "arquivo"]]);
  assert.equal(chamadas.length, 1);
});

test("arquivo recusado e acima de 10 MiB voltam 422 com a mensagem em texto", async (t) => {
  const { app, chamar } = await subir({ servico: { lerArquivo: () => { throw new ArquivoRecusado("O CSV não está em UTF-8."); } } });
  t.after(() => app.close());
  const recusado = await chamar("POST", "/leitura", formulario());
  assert.deepEqual([recusado.status, recusado.json()], [422, { detail: "O CSV não está em UTF-8." }]);
  const grande = await chamar("POST", "/leitura", formulario({}, Buffer.alloc(TAMANHO_MAXIMO + 10, 0x41)));
  assert.deepEqual([grande.status, grande.json()], [422, { detail: "Arquivo maior que 10 MiB. Divida a planilha em arquivos menores." }]);
});

test("criar: 201 para lote novo, 200 para o mesmo arquivo e mapeamento; mapeamento inválido é 422", async (t) => {
  let criado = true;
  const { app, chamadas, chamar } = await subir({
    servico: {
      criar: (...argumentos) => (argumentos[4] as Record<string, unknown> | undefined)?.cnpj === 7
        ? { mapeamentoInvalido: [{ campo: "razao_social", mensagem: "Associe uma coluna a Razão social." }] }
        : { lote: { id: LOTE }, criado },
    },
  });
  t.after(() => app.close());
  const novo = await chamar("POST", "", formulario({ mapeamento: JSON.stringify({ razao_social: 0, cnpj: null }) }));
  assert.deepEqual([novo.status, novo.json()], [201, { id: LOTE }]);
  assert.deepEqual(chamadas[0].argumentos.slice(1), [{}, { razao_social: 0, cnpj: null }]);
  criado = false;
  assert.equal((await chamar("POST", "", formulario())).status, 200);
  assert.equal(chamadas[1].argumentos[2], undefined);

  for (const ruim of ["[1]", "{\"razao_social\": -1}", "{\"razao_social\": \"A\"}", "nao-json"]) {
    const resposta = await chamar("POST", "", formulario({ mapeamento: ruim }));
    assert.deepEqual([resposta.status, (resposta.json().detail as { loc: string[] }[])[0].loc], [422, ["body", "mapeamento"]], ruim);
  }
  const semRazao = await chamar("POST", "", formulario({ mapeamento: JSON.stringify({ cnpj: 7 }) }));
  assert.equal(semRazao.status, 422);
  assert.deepEqual(semRazao.json().detail, [{
    type: "mapeamento_invalido", loc: ["body", "mapeamento", "razao_social"], msg: "Associe uma coluna a Razão social.", input: null,
  }]);
});

test("edição valida o corpo e o caminho e só repassa campos conhecidos", async (t) => {
  const { app, chamadas, chamar } = await subir({
    servico: { editarLinha: (...a) => (a[4] as { acao?: string }).acao === "ignorar" ? { invalido: "Linha 2: não." } : { lote: { id: LOTE } } },
  });
  t.after(() => app.close());
  const ok = await chamar("PATCH", `/${LOTE}/linhas/2`, { valores: { razao_social: "Nova", cidade: null, desconhecido: "x" }, excluida: false });
  assert.equal(ok.status, 200);
  assert.deepEqual(chamadas[0].argumentos, [LOTE, 2, { valores: { razao_social: "Nova", cidade: null }, excluida: false, acao: undefined }]);
  await chamar("PATCH", `/${LOTE}/linhas/3`, { acao: null });
  assert.deepEqual(chamadas[1].argumentos[2], { valores: undefined, excluida: undefined, acao: null });
  const recusada = await chamar("PATCH", `/${LOTE}/linhas/2`, { acao: "ignorar" });
  assert.deepEqual([recusada.status, recusada.json()], [422, { detail: "Linha 2: não." }]);

  for (const [caminho, corpo] of [
    [`/${LOTE}/linhas/2`, { acao: "apagar" }], [`/${LOTE}/linhas/2`, { excluida: "sim" }],
    [`/${LOTE}/linhas/2`, { valores: { razao_social: "x".repeat(401) } }], [`/${LOTE}/linhas/0`, {}], ["/nao-uuid/linhas/2", {}],
  ] as const) {
    assert.equal((await chamar("PATCH", caminho, corpo)).status, 422, `${caminho} ${JSON.stringify(corpo)}`);
  }
  assert.equal(chamadas.length, 3);
});

test("confirmação: 200 com o lote, 409 com as linhas a revisar, 404 e 409 do serviço em {detail}", async (t) => {
  let resultado: unknown = { lote: { id: LOTE, estado: "confirmado" } };
  const { app, chamar } = await subir({ servico: { confirmar: () => resultado, detalhar: () => { throw new ErroAcesso(404, "Importação não encontrada."); } } });
  t.after(() => app.close());
  assert.deepEqual((await chamar("POST", `/${LOTE}/confirmar`)).json(), { id: LOTE, estado: "confirmado" });
  resultado = { pendencias: [{ numero: 12, campo: "razao_social", mensagem: "Linha 12: razão social não informada." }, { numero: 3, campo: null, mensagem: "Linha 3: x" }] };
  const conflito = await chamar("POST", `/${LOTE}/confirmar`);
  assert.equal(conflito.status, 409);
  assert.deepEqual(conflito.json(), { detail: [
    { type: "revisar_linha", loc: ["linhas", 12, "razao_social"], msg: "Linha 12: razão social não informada.", input: null },
    { type: "revisar_linha", loc: ["linhas", 3], msg: "Linha 3: x", input: null },
  ] });
  const ausente = await chamar("GET", `/${LOTE}`);
  assert.deepEqual([ausente.status, ausente.json()], [404, { detail: "Importação não encontrada." }]);
});

test("sem token é 401 e sem fornecedor:gerenciar é 403 em todas as rotas, sem chegar ao serviço nem ler o arquivo", async (t) => {
  const semToken = await subir({ autenticar: async () => { throw new ErroAcesso(401, "Não autenticado"); } });
  t.after(() => semToken.app.close());
  const negar = () => { throw new ErroAcesso(403, "Sem permissão"); };
  const semPermissao = await subir({ permitido: false, servico: { detalhar: negar, editarLinha: negar, confirmar: negar } });
  t.after(() => semPermissao.app.close());
  const rotas: [string, string, (() => FormData | object | undefined)][] = [
    ["GET", "/modelo", () => undefined], ["POST", "/leitura", () => formulario()], ["POST", "", () => formulario()],
    ["GET", `/${LOTE}`, () => undefined], ["PATCH", `/${LOTE}/linhas/2`, () => ({ excluida: true })], ["POST", `/${LOTE}/confirmar`, () => undefined],
  ];
  for (const [metodo, caminho, corpo] of rotas) {
    const r401 = await semToken.chamar(metodo, caminho, corpo());
    assert.deepEqual([r401.status, r401.json()], [401, { detail: "Não autenticado" }], `${metodo} ${caminho}`);
    const r403 = await semPermissao.chamar(metodo, caminho, corpo());
    assert.deepEqual([r403.status, r403.json()], [403, { detail: "Sem permissão" }], `${metodo} ${caminho}`);
  }
  assert.equal(semToken.chamadas.length, 0);
  assert.deepEqual(semPermissao.chamadas.map((c) => c.metodo), ["detalhar", "editarLinha", "confirmar"]);
});
