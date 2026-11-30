import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { EmpresaService, type Ator } from "../../../empresa/application/empresa.service";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation } from "../../../../infra/http/http";
import { FornecedoresService } from "../../application/fornecedores.service";
import { PrecosService, type FiltroPrecos, type PrecosRepositorio } from "../../application/precos.service";
import type { PlanoRevisao } from "../../domain/preco";
import { casos, type Caso } from "./acervo.casos";
import { FornecedoresController } from "./fornecedores.controller";
import { PrecosController } from "./precos.controller";

const ATOR = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;
const SEM_VALOR = { id: "5", status: "pendente", descricao: null, unidade: null, preco_unitario: null, centro_custo_codigo: null };

const DIVERGENCIAS: Record<string, { motivo: string; preco_unitario: string }> = {
  "preco_unitario número flutuante inteiro": {
    motivo: "O JSON 100.0 chega ao Nest como o número 100: o parser do Node não distingue float de inteiro. "
      + "O legado lê float e devolve 100.0. O front envia JSON.stringify(100), que o legado também lê como inteiro.",
    preco_unitario: "100",
  },
  "preco_unitario número com expoente inteiro": {
    motivo: "O JSON 1e3 chega ao Nest como o número 1000; o legado lê float e devolve 1000.0.",
    preco_unitario: "1000",
  },
  "preco_unitario menos zero fracionário": {
    motivo: "O JSON -0.0 chega ao Nest como o número -0, que o JavaScript escreve como 0; o legado devolve -0.0.",
    preco_unitario: "0",
  },
};

type Erro422 = { type: string; msg: string; input: unknown; ctx?: { min_length?: number } };

/**
 * O legado aparta os espaços antes de medir o texto, então "   " é string_too_short. O pipe de infra/http
 * classifica o texto como chegou, vê comprimento suficiente e devolve value_error sem ctx, com a mesma msg.
 * Quando a infra classificar o valor já aparado, este mapeamento deve falhar e ser removido.
 */
function esperadoPeloPipe(detail: unknown) {
  return (detail as Erro422[]).map((erro) => {
    const { input, ctx } = erro;
    const minimo = ctx?.min_length;
    if (erro.type !== "string_too_short" || typeof input !== "string" || minimo === undefined) return erro;
    if ([...input].length < minimo || [...input.trim()].length >= minimo) return erro;
    return { type: "value_error", msg: erro.msg, input: erro.input, loc: (erro as unknown as { loc: unknown }).loc };
  });
}

async function subir() {
  const planos: PlanoRevisao[] = [];
  const fornecedores: object[] = [];
  const filtros: FiltroPrecos[] = [];
  const ids: string[] = [];
  const repositorio: PrecosRepositorio = {
    transacao: async (_ator, _empresa, _permissao, executar) => executar({
      listar: async (filtro) => { filtros.push(filtro); return { total: 0, itens: [] }; },
      detalhar: async (id) => { ids.push(id); return { id: 5, preco_unitario: "32.5000", status: "pendente" }; },
      bloquear: async () => SEM_VALOR,
      aplicar: async (_atual, plano) => { planos.push(plano); },
    }, { usuarioId: "usuario-1", permissoes: [] }),
  };

  @Module({
    controllers: [PrecosController, FornecedoresController],
    providers: [
      { provide: EmpresaService, useValue: { autenticar: async () => ATOR } },
      { provide: PrecosService, useValue: new PrecosService(repositorio) },
      {
        provide: FornecedoresService,
        useValue: {
          detalhar: async () => ({ id: "f" }),
          criar: async (_ator: Ator, _empresa: string | undefined, novo: object) => {
            fornecedores.push(JSON.parse(JSON.stringify(novo)));
            return { fornecedor: { id: "f" } };
          },
        },
      },
    ],
  })
  class ModuloDeTeste {}

  const app = await NestFactory.create<NestExpressApplication>(ModuloDeTeste, { logger: false, abortOnError: false, bodyParser: false });
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  return { app, base, planos, fornecedores, filtros, ids };
}

type Aceito = { acao?: string; correcao?: Record<string, string | null> | null; justificativa?: string | null };

test("os 422 de preços e fornecedores são os do legado (type, loc, msg, input e ctx)", async (t) => {
  const { app, base, planos, fornecedores } = await subir();
  t.after(() => app.close());

  async function conferir(caso: Caso) {
    const resposta = await fetch(`${base}${caso.url}`, {
      method: caso.metodo,
      headers: caso.corpo === undefined ? {} : { "Content-Type": "application/json" },
      body: caso.corpo,
    });
    const texto = await resposta.text();
    if (caso.status === 422) {
      assert.equal(resposta.status, 422, texto);
      assert.deepEqual(JSON.parse(texto).detail, esperadoPeloPipe(caso.detail));
      return;
    }
    const aceito = caso.aceito as Aceito | undefined;
    const mudancas = Object.entries(aceito?.correcao ?? {}).filter(([, valor]) => valor !== null);
    if (aceito?.acao === "corrigir" && mudancas.length === 0) {
      assert.equal(resposta.status, 422, texto);
      assert.equal(typeof JSON.parse(texto).detail, "string");
      return;
    }
    const criacao = caso.metodo === "POST" && caso.url === "/fornecedores";
    assert.equal(resposta.status, criacao ? 201 : caso.status, texto);
    if (caso.url.endsWith("/revisao") && aceito) {
      const plano = planos.at(-1) as PlanoRevisao;
      const divergencia = DIVERGENCIAS[caso.nome];
      const esperado = Object.fromEntries(mudancas.map(([campo, valor]) =>
        [campo, campo === "preco_unitario" && divergencia ? divergencia.preco_unitario : valor]));
      assert.deepEqual(plano.mudancas, esperado);
      assert.equal(plano.justificativa, aceito.justificativa ?? null);
      if (esperado.preco_unitario !== undefined) {
        assert.equal(plano.depois.preco_unitario, esperado.preco_unitario);
        assert.equal(JSON.parse(texto).preco_unitario, esperado.preco_unitario);
      }
    }
    if (criacao) {
      const recebido = fornecedores.at(-1) as Record<string, unknown>;
      for (const [campo, valor] of Object.entries(caso.aceito as Record<string, unknown>)) {
        assert.equal(recebido[campo] ?? null, valor, campo);
      }
    }
  }

  const falhas: string[] = [];
  for (const caso of casos) {
    try {
      await conferir(caso);
    } catch (erro) {
      falhas.push(`${caso.nome}: ${(erro as Error).message}`);
    }
  }
  assert.deepEqual(falhas, []);
  for (const nome of Object.keys(DIVERGENCIAS)) assert.ok(casos.some((caso) => caso.nome === nome), nome);
});

test("as divergências conhecidas de preco_unitario descrevem o motivo e diferem só na escala do texto", () => {
  for (const [nome, { motivo, preco_unitario }] of Object.entries(DIVERGENCIAS)) {
    const legado = (casos.find((caso) => caso.nome === nome)?.aceito as Aceito).correcao?.preco_unitario as string;
    assert.ok(motivo.length > 20, nome);
    assert.ok(Number(legado) === Number(preco_unitario), nome);
    assert.notEqual(legado, preco_unitario, nome);
  }
});

test("a consulta aceita pelo legado chega ao serviço com os mesmos valores", async (t) => {
  const { app, base, filtros, ids } = await subir();
  t.after(() => app.close());
  assert.equal((await fetch(`${base}/precos?limite=1_0&deslocamento=%2B5&busca=a&limite=%207`)).status, 200);
  assert.equal((await fetch(`${base}/precos/%2B00005`)).status, 200);
  assert.equal((await fetch(`${base}/precos/9223372036854775807`)).status, 200);
  assert.deepEqual(filtros, [{ busca: "a", limite: 7, deslocamento: 5, categoria: undefined }]);
  assert.deepEqual(ids, ["5", "9223372036854775807"]);
});
