import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { BuscaService } from "../application/busca.service";
import { ATOR, DadosFalsos } from "../application/dobles";
import { BuscaIndisponivel } from "../domain/busca";
import { MeiliHttp } from "./meili-http";

// Integração real: TRACO_BUSCA_MEILI_URL e TRACO_BUSCA_MEILI_KEY apontam para um Meilisearch descartável.
const url = process.env.TRACO_BUSCA_MEILI_URL;
const chave = process.env.TRACO_BUSCA_MEILI_KEY ?? "";
const opcoes = { skip: url ? false : "defina TRACO_BUSCA_MEILI_URL para rodar contra um Meilisearch real" };

const prefixo = `busca_it_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
const A = randomUUID();
const B = randomUUID();
const FILTRAVEIS = ["empresa_id", "obra_id", "insumo_id", "quantidade", "area", "status", "tipo"];

async function meili(metodo: string, caminho: string, corpo?: unknown) {
  const resposta = await fetch(`${url}${caminho}`, {
    method: metodo,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const json = await resposta.json() as { taskUid?: number; status?: string };
  assert.ok(resposta.ok, `${metodo} ${caminho}: ${JSON.stringify(json)}`);
  if (json.taskUid !== undefined) await tarefa(json.taskUid);
  return json;
}

async function tarefa(uid: number) {
  for (let i = 0; i < 100; i++) {
    const resposta = await fetch(`${url}/tasks/${uid}`, { headers: { Authorization: `Bearer ${chave}` } });
    const { status, error } = await resposta.json() as { status: string; error?: unknown };
    if (status === "succeeded") return;
    assert.ok(["enqueued", "processing"].includes(status), `tarefa ${uid}: ${JSON.stringify(error)}`);
    await new Promise((resolver) => setTimeout(resolver, 50));
  }
  assert.fail(`tarefa ${uid} não terminou`);
}

async function popular(sufixo: string, documentos: object[], exibidos?: string[]) {
  const indice = `${prefixo}${sufixo}`;
  await meili("POST", "/indexes", { uid: indice, primaryKey: "id" });
  await meili("PUT", `/indexes/${indice}/settings/filterable-attributes`, FILTRAVEIS);
  if (exibidos) await meili("PUT", `/indexes/${indice}/settings/displayed-attributes`, exibidos);
  await meili("POST", `/indexes/${indice}/documents`, documentos);
}

const historico = (id: number, empresa: string, extras: object = {}) => ({
  id: `h${id}`, tipo: "controle_proposta", registro_id: id, titulo: `Proposta galpão ${id}`, codigo: null, obra_id: 4,
  status: "aprovado", documento_id: 9, arquivo: "gestao.xlsx", aba: "Controle", linha: id, empresa_id: empresa, ...extras,
});

// Atributos exibidos do índice de histórico real (`CONFIG_INDICE_HISTORICO`): sem `empresa_id`.
const EXIBIDOS_HISTORICO = ["id", "tipo", "registro_id", "titulo", "codigo", "obra_id", "status", "documento_id", "arquivo", "aba", "linha"];

const linhaHistorico = (id: number, empresa: string, extras: object = {}) => ({
  empresa, tipo: "controle_proposta" as const, registro_id: String(id), obra_id: 4, status: "aprovado", documento_id: 9,
  arquivo: "gestao.xlsx", aba: "Controle", linha: id, ...extras,
});

const servico = () => new BuscaService(new MeiliHttp(() => ({ url, chave, prefixo }), 5000), new DadosFalsos({
  historico: [
    linhaHistorico(1, A), linhaHistorico(2, A, { status: "pendente" }), linhaHistorico(3, B), linhaHistorico(4, A, { tipo: "centro_custo" }),
  ],
}, {}));

before(async () => {
  if (!url) return;
  await popular("", [
    { id: 1, empresa_id: A, obra_id: 1, descricao: "concreto fck 30", quantidade: 100 },
    { id: 2, empresa_id: A, obra_id: 2, descricao: "concreto usinado", quantidade: 110 },
    { id: 3, empresa_id: B, obra_id: 1, descricao: "concreto da outra empresa", quantidade: 100 },
  ]);
  await popular("_obras", [
    ...[80, 90, 100, 110, 120].map((area, i) => ({ id: i + 1, empresa_id: A, tipologia: "galpão", area })),
    { id: 99, empresa_id: B, tipologia: "galpão", area: 100 },
  ]);
  await popular("_historico", [
    historico(1, A), historico(2, A, { status: "pendente" }), historico(3, B), historico(4, A, { tipo: "centro_custo" }),
  ], EXIBIDOS_HISTORICO);
  await popular("_textos", [{ id: 1, empresa_id: A, obra_id: 1, texto: "fundação em estacas escavadas" }]);
  await popular("_orcamentos", [{ id: randomUUID(), empresa_id: A, titulo: "galpão" }]);
});

after(async () => {
  if (!url) return;
  for (const sufixo of ["", "_obras", "_historico", "_textos", "_orcamentos"]) {
    await fetch(`${url}/indexes/${prefixo}${sufixo}`, { method: "DELETE", headers: { Authorization: `Bearer ${chave}` } });
  }
});

test("Meilisearch real: o filtro de empresa isola os índices", opcoes, async () => {
  const acesso = { empresa: A, permissoes: ["projeto:ver", "projeto:importar"] };
  const historicoA = await servico().historico(ATOR, acesso, { q: "galpão", incluirPendentes: false, limite: 20, offset: 0 });
  assert.deepEqual(historicoA.registros.map((r) => r.registro_id).sort(), ["1", "4"]);
  assert.equal(historicoA.total_estimado, 2);
  const comPendentes = await servico().historico(ATOR, acesso, { q: "galpão", incluirPendentes: true, limite: 20, offset: 0 });
  assert.deepEqual(comPendentes.registros.map((r) => r.registro_id).sort(), ["1", "2", "4"]);
  const filtrado = await servico().historico(ATOR, acesso, { q: "galpão", tipo: "centro_custo", obraId: 4, incluirPendentes: false, limite: 20, offset: 0 });
  assert.deepEqual(filtrado.registros.map((r) => r.registro_id), ["4"]);

  const { ids } = await servico().selecionarCandidatos(A, "galpão");
  assert.deepEqual(ids.sort(), [1, 2, 3, 4, 5]);
});

test("Meilisearch real: faixa de medida, paginação e trecho dos textos", opcoes, async () => {
  const { ids, fatorFaixa } = await servico().selecionarCandidatos(A, "galpão", { area: 100 });
  assert.equal(fatorFaixa, 1.25);
  assert.deepEqual(ids.sort(), [1, 2, 3, 4, 5]);

  const dados = new DadosFalsos({
    itens: [1, 2, 3].map((id) => ({
      id: String(id), obra_id: 1, obra_nome: "Obra", documento_id: 2, nome_arquivo: "a", revisao: null, aba: "x", linha: id,
      descricao: "concreto", unidade: null, quantidade: null, insumo_id: null, insumo_codigo: null, insumo_nome: null, empresa: A,
    })),
    textos: [{
      id: "1", obra_id: 1, obra_nome: "Obra", documento_id: 2, nome_arquivo: "a", caminho: null, revisao: null, pagina: 1, metodo: "pdf", empresa: A,
    }],
  }, { [A]: ["projeto:ver"] });
  const busca = new BuscaService(new MeiliHttp(() => ({ url, chave, prefixo }), 5000), dados);
  const acesso = { empresa: A, permissoes: ["projeto:ver"] };
  const primeira = await busca.itens(ATOR, acesso, { q: "concreto", limite: 1, offset: 0 });
  assert.equal(primeira.itens.length, 1);
  assert.equal(primeira.proximo_offset, 1);
  const segunda = await busca.itens(ATOR, acesso, { q: "concreto", limite: 5, offset: 1 });
  assert.equal(segunda.itens.length, 1);
  assert.equal(segunda.proximo_offset, null);

  const textos = await busca.textos(ATOR, acesso, { q: "estacas", limite: 10, offset: 0 });
  assert.match(textos.textos[0].trecho, /«estacas»/);
});

test("Meilisearch real: índice inexistente e servidor fora do ar viram BuscaIndisponivel", opcoes, async () => {
  const semIndice = new BuscaService(new MeiliHttp(() => ({ url, chave, prefixo: "nao_existe" }), 5000), new DadosFalsos({}, {}));
  await assert.rejects(semIndice.historico(ATOR, { empresa: A, permissoes: [] }, { q: "x", incluirPendentes: false, limite: 1, offset: 0 }), BuscaIndisponivel);
  const fora = new BuscaService(new MeiliHttp(() => ({ url: "http://127.0.0.1:1", chave, prefixo }), 500), new DadosFalsos({}, {}));
  await assert.rejects(fora.historico(ATOR, { empresa: A, permissoes: [] }, { q: "x", incluirPendentes: false, limite: 1, offset: 0 }), BuscaIndisponivel);
});
