import "reflect-metadata";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { Module, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { EmpresaService } from "../../../empresa/application/empresa.service";
import { ErroAcesso } from "../../../empresa/domain/acesso";
import { FastApiExceptionFilter, legacyJsonBody, legacyValidation } from "../../../../infra/http/http";
import {
  ATOR, CandidatosFalsos, DadosFalsos, EMPRESA_A, EMPRESA_B, ModeloFalso, RankingFalso,
} from "../../application/dobles";
import { PlanejamentoService } from "../../application/planejamento.service";
import type { ObraReferencia } from "../../domain/planejamento";
import { PlanejamentoController } from "./planejamento.controller";
import { validarChaves } from "./planejamento.dto";

const PERMISSOES = { [EMPRESA_A]: ["obra:ver", "projeto:ver"], [EMPRESA_B]: ["projeto:ver"] };

const obra = (id: number, empresa: string): ObraReferencia & { empresa: string } => ({
  id, nome: `Obra ${id}`, tipologia: "Galpão", cidade: "Cidade", uf: "SP", ano: 2021, area_m2: "1000.00", status: "aprovado",
  comprimento: "50", largura: null, altura: null, capacidade: null, fundacao: "Sapata", arquivo: "orc.xlsx", empresa,
});

async function subir() {
  const dados = new DadosFalsos([obra(1, EMPRESA_A), obra(2, EMPRESA_B)], PERMISSOES);
  const candidatos = new CandidatosFalsos({ [EMPRESA_A]: [1], [EMPRESA_B]: [2] });
  const ranking = new RankingFalso((_, lista) => lista.map((c) => ({
    id: c.id, similaridade: 88, comparados: [{ campo: "Área construída", diferenca_pct: -79.16666666666666 }], ausentes: [],
  })));
  const modelo = new ModeloFalso();
  const servico = new PlanejamentoService({ dados, candidatos, ranking, modelo, validarChaves, nomeDoModelo: "modelo-teste" });

  @Module({
    controllers: [PlanejamentoController],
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
      { provide: PlanejamentoService, useValue: servico },
    ],
  })
  class Teste {}
  const app = await NestFactory.create<NestExpressApplication>(Teste, { logger: false, abortOnError: false, bodyParser: false });
  legacyJsonBody(app);
  app.useGlobalFilters(new FastApiExceptionFilter());
  app.useGlobalPipes(legacyValidation());
  await app.listen(0, "127.0.0.1");
  const { port } = (app as INestApplication).getHttpServer().address() as AddressInfo;
  const chamar = async (caminho: string, corpo: unknown, cabecalhos: Record<string, string> = { Authorization: "Bearer valido", "X-Empresa-Id": EMPRESA_A }) => {
    const resposta = await fetch(`http://127.0.0.1:${port}/planejamento/${caminho}`, {
      method: "POST", headers: { "content-type": "application/json", ...cabecalhos }, body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
    });
    return { status: resposta.status, corpo: await resposta.json() as unknown, cabecalhos: resposta.headers };
  };
  return { app, chamar, candidatos, ranking, modelo };
}

test("HTTP semelhantes: 200 com a resposta do legado, decimais do pedido convertidos e empresa isolada", async (t) => {
  const { app, chamar, ranking, candidatos } = await subir();
  t.after(() => app.close());
  const ok = await chamar("semelhantes", { tipologia: "Galpão", area: "4800.0", comprimento: 48, uf: "SP", extra: true });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.corpo, {
    semelhantes: [{
      obra: {
        id: 1, nome: "Obra 1", tipologia: "Galpão", cidade: "Cidade", uf: "SP", ano: 2021, area_m2: "1000.00", status: "aprovado",
        comprimento: "50", largura: null, altura: null, capacidade: null, fundacao: "Sapata", arquivo: "orc.xlsx",
      },
      similaridade: 88, comparados: [{ campo: "Área construída", diferenca_pct: -79.16666666666666 }], ausentes: [],
    }],
    fator_faixa: null,
  });
  assert.deepEqual(ranking.chamadas[0].chaves, {
    tipologia: "Galpão", area: 4800, capacidade: null, comprimento: 48, largura: null, altura: null, fundacao: null, uf: "SP",
  });
  assert.deepEqual(candidatos.chamadas[0], { empresa: EMPRESA_A, tipologia: "Galpão", medidas: { area: 4800, comprimento: 48 } });
});

test("HTTP semelhantes: 401, 403 antes da validação do corpo, 422 no formato do FastAPI", async (t) => {
  const { app, chamar } = await subir();
  t.after(() => app.close());
  const semToken = await chamar("semelhantes", { tipologia: "x" }, {});
  assert.equal(semToken.status, 401);
  assert.equal(semToken.cabecalhos.get("www-authenticate"), "Bearer");

  const semPermissao = await chamar("semelhantes", { area: -1 }, { Authorization: "Bearer valido", "X-Empresa-Id": EMPRESA_B });
  assert.deepEqual([semPermissao.status, semPermissao.corpo], [403, { detail: "Sem permissão" }]);

  const invalido = await chamar("semelhantes", { area: -1, uf: "sp", fundacao: "" });
  assert.equal(invalido.status, 422);
  assert.deepEqual((invalido.corpo as { detail: { type: string; loc: unknown[] }[] }).detail.map(({ type, loc }) => [type, loc]), [
    ["missing", ["body", "tipologia"]],
    ["greater_than_equal", ["body", "area"]],
    ["string_too_short", ["body", "fundacao"]],
    ["string_pattern_mismatch", ["body", "uf"]],
  ]);
  const naoNumero = await chamar("semelhantes", { tipologia: "Galpão", area: "abc" });
  assert.deepEqual(naoNumero.corpo, { detail: [{ type: "decimal_parsing", loc: ["body", "area"], msg: "Input should be a valid decimal", input: "abc" }] });
});

test("HTTP semelhantes: busca e ranking fora do ar são 503 com detail; saída não finita é 422", async (t) => {
  const { app, chamar, ranking, candidatos } = await subir();
  t.after(() => app.close());
  ranking.falha = "indisponivel";
  assert.deepEqual(Object.values(await chamar("semelhantes", { tipologia: "Galpão" })).slice(0, 2),
    [503, { detail: "Ranking de semelhança temporariamente indisponível" }]);
  ranking.falha = "nao-finito";
  const naoFinito = await chamar("semelhantes", { tipologia: "Galpão", area: "1e-310" });
  assert.deepEqual([naoFinito.status, naoFinito.corpo], [422, { detail: [{
    type: "value_error", loc: ["body"], msg: "Value error, as medidas informadas não produzem uma comparação numérica válida",
    input: { tipologia: "Galpão", area: "1e-310" }, ctx: { error: {} },
  }] }]);
  candidatos.indisponivel = true;
  assert.deepEqual(Object.values(await chamar("semelhantes", { tipologia: "Galpão" })).slice(0, 2),
    [503, { detail: "Busca temporariamente indisponível" }]);
});

test("HTTP assistente: Bedrock fora do ar é 503; pergunta inválida é 422; resposta completa no formato do legado", async (t) => {
  const { app, chamar, modelo } = await subir();
  t.after(() => app.close());
  assert.deepEqual(Object.values(await chamar("assistente", { pergunta: "galpão de 1000 m²" })).slice(0, 2),
    [503, { detail: "Assistente temporariamente indisponível" }]);

  const curta = await chamar("assistente", { pergunta: "ab" });
  assert.deepEqual((curta.corpo as { detail: { type: string }[] }).detail.map(({ type }) => type), ["string_too_short"]);

  modelo.respostas.push(
    { mensagem: { role: "assistant", content: [{ toolUse: { toolUseId: "t", name: "montar_busca",
      input: { entendimento: "Um galpão", tipologia: "Galpão", area: 1000.5, largura: "x", uf: "sp", capacidade: 1e-7 } } }] }, parada: "tool_use" },
    { mensagem: { role: "assistant", content: [{ text: "### Referências\nObra 1" }] }, parada: "end_turn" },
  );
  const ok = await chamar("assistente", { pergunta: "galpão de 1000 m²" });
  assert.equal(ok.status, 200);
  const corpo = ok.corpo as Record<string, unknown>;
  assert.deepEqual(Object.keys(corpo), ["semelhantes", "fator_faixa", "entendimento", "chaves", "resposta", "modelo"]);
  assert.deepEqual(corpo.chaves, {
    tipologia: "Galpão", area: "1000.5", capacidade: "1E-7", comprimento: null, largura: null, altura: null, fundacao: null, uf: "SP",
  });
  assert.equal(corpo.resposta, "### Referências\nObra 1");
  assert.equal(corpo.modelo, "modelo-teste");
  assert.deepEqual((corpo.semelhantes as { obra: { id: number } }[]).map(({ obra }) => obra.id), [1]);
});

test("HTTP: JSON inválido no corpo é 422 antes da autenticação, como no FastAPI", async (t) => {
  const { app, chamar } = await subir();
  t.after(() => app.close());
  const r = await chamar("semelhantes", "{", {});
  assert.equal(r.status, 422);
});
