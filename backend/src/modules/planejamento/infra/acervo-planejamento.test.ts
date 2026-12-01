import assert from "node:assert/strict";
import { test } from "node:test";
import type { AcervoPublico } from "../../acervo/acervo.module";
import { ATOR, EMPRESA_A } from "../application/dobles";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { ErroFerramenta } from "../domain/ferramentas";
import { AcervoDoModulo } from "./acervo-planejamento";

const acesso = { empresa: EMPRESA_A, permissoes: ["obra:ver", "preco:ver"] };

function montar(falha?: Error) {
  const chamadas: unknown[][] = [];
  const registrar = (nome: string, resposta: unknown) => async (...args: unknown[]) => {
    chamadas.push([nome, ...args]);
    if (falha) throw falha;
    return resposta;
  };
  const publico = {
    detalharObra: registrar("detalharObra", { obra: {}, itens: [] }),
    compararObras: registrar("compararObras", []),
    consultarPrecos: registrar("consultarPrecos", { precos: [], truncado: false }),
  } as unknown as AcervoPublico;
  return { acervo: new AcervoDoModulo(publico), chamadas };
}

test("as leituras do acervo usam a empresa do acesso", async () => {
  const { acervo, chamadas } = montar();
  await acervo.obra(ATOR, acesso, 7);
  await acervo.obras(ATOR, acesso, [1, 2]);
  await acervo.precos(ATOR, acesso, { busca: "aço", limite: 10 });
  assert.deepEqual(chamadas, [
    ["detalharObra", ATOR, EMPRESA_A, 7],
    ["compararObras", ATOR, EMPRESA_A, [1, 2]],
    ["consultarPrecos", ATOR, EMPRESA_A, { busca: "aço", limite: 10 }],
  ]);
});

test("404 e 403 do acervo viram mensagens para o modelo; outras falhas passam como estão", async () => {
  await assert.rejects(montar(new ErroAcesso(404, "Obra não encontrada")).acervo.obra(ATOR, acesso, 1),
    (erro) => erro instanceof ErroFerramenta && erro.message === "obra não encontrada na sua empresa");
  await assert.rejects(montar(new ErroAcesso(403, "Sem permissão")).acervo.precos(ATOR, acesso, { busca: "x", limite: 1 }),
    (erro) => erro instanceof ErroFerramenta && erro.message === "sem permissão para esta consulta");
  const banco = new ErroAcesso(503, "Banco fora do ar");
  await assert.rejects(montar(banco).acervo.obras(ATOR, acesso, [1, 2]), (erro) => erro === banco);
});
