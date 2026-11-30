import assert from "node:assert/strict";
import { test } from "node:test";
import { CONFIG_INDICES } from "../domain/indices";
import { DadosFalsos, indicesFalsos, ServidorMeiliFalso } from "./dobles";
import { Indexador, type Modo } from "./indexador";
import { BancoErro, MeiliErro } from "./portas";

const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

function montar(modo: Modo = "ativo", prefixo = "traco_itens") {
  const dados = new DadosFalsos();
  const servidor = new ServidorMeiliFalso();
  const indexador = new Indexador(dados, indicesFalsos(servidor, prefixo), { modo, dormir: async () => undefined });
  return { dados, servidor, indexador, prefixo };
}

function popular(dados: DadosFalsos) {
  const item = (id: number, empresa: string, consultavel = true) => {
    dados.itens.set(id, { consultavel, linha: { id: String(id), empresa_id: empresa, obra_id: id, descricao: `item ${id}`,
      descricao_normalizada: `item ${id}`, unidade: "un", quantidade: "2.0000", insumo_id: null } });
  };
  item(1, A); item(2, A); item(3, B); item(4, B, false);
  dados.obras.push(
    { linha: { id: 10, empresa_id: A, nome: "Obra A", tipologia: "silo", status: "concluida", area_m2: "100" }, atualizado: 1, indexado: null },
    { linha: { id: 11, empresa_id: B, nome: "Obra B", tipologia: "galpao", status: "concluida", area_m2: null }, atualizado: 1, indexado: null },
  );
  dados.orcamentos.push(
    { linha: { id: A.replace(/a/g, "c"), empresa_id: A, codigo: "O-1", titulo: "T", status: "rascunho", criado_em: new Date(0) },
      atualizado: 1, indexado: null },
  );
  dados.documentos.push(
    { id: 100, lido_em: "t1", texto_indexado: null, textos: [
      { id: "1", empresa_id: A, obra_id: 10, documento_id: 100, texto: "p1", nome_arquivo: "a.pdf" },
      { id: "2", empresa_id: A, obra_id: 10, documento_id: 100, texto: "p2", nome_arquivo: "a.pdf" }] },
    { id: 101, lido_em: null, texto_indexado: null, textos: [
      { id: "3", empresa_id: B, obra_id: 11, documento_id: 101, texto: "x", nome_arquivo: "b.pdf" }] },
  );
  dados.historico.centro_custo = [
    { linha: { id: 1, empresa_id: B, documento_id: 100, arquivo: "h.xlsx", aba: "A", linha: 1, status: "aprovado", nome: "N", codigo: "1" },
      atualizado: 1, indexado: null },
  ];
  for (const id of dados.itens.keys()) dados.enfileirar(id);
}

const docs = (s: ServidorMeiliFalso, uid: string) => s.documentos(uid);

test("cria os índices com a configuração esperada e semeia a fila só quando o índice de itens não existe", async () => {
  const { dados, servidor, indexador } = montar();
  popular(dados);
  await indexador.prepararIndices();
  assert.equal(dados.semeou, 1);
  assert.deepEqual(servidor.configuracoes.get("traco_itens"), CONFIG_INDICES.itens);
  assert.deepEqual(servidor.configuracoes.get("traco_itens_historico"), CONFIG_INDICES.historico);
  const escritas = servidor.escritas.length;
  await indexador.prepararIndices();
  assert.equal(dados.semeou, 1);
  assert.equal(servidor.escritas.length, escritas, "configuração igual não gera escrita");
});

test("cada documento carrega o empresa_id da sua linha, em todos os índices", async () => {
  const { dados, servidor, indexador } = montar();
  popular(dados);
  await indexador.prepararIndices();
  while (await indexador.passo()) { /* drena */ }
  const esperado = {
    traco_itens: { [A]: 2, [B]: 1 }, traco_itens_obras: { [A]: 1, [B]: 1 }, traco_itens_orcamentos: { [A]: 1 },
    traco_itens_textos: { [A]: 2 }, traco_itens_historico: { [B]: 1 },
  };
  for (const [uid, contagem] of Object.entries(esperado)) assert.deepEqual(servidor.contagemPorEmpresa(uid), contagem, uid);
  const origem = new Map([...dados.itens].map(([id, i]) => [String(id), i.linha.empresa_id]));
  for (const doc of docs(servidor, "traco_itens")) assert.equal(doc.empresa_id, origem.get(String(doc.id)), String(doc.id));
  assert.deepEqual((await dados.pendentes()), { itens: 0, textos: 0, obras: 0, orcamentos: 0, historico: 0 });
});

test("reprocessar tudo regrava os mesmos documentos sem duplicar", async () => {
  const { dados, servidor, indexador } = montar();
  popular(dados);
  await indexador.prepararIndices();
  while (await indexador.passo()) { /* drena */ }
  const antes = new Map([...servidor.indices].map(([uid, i]) => [uid, JSON.stringify([...i.entries()].sort())]));
  const primeiro = await indexador.reindexar();
  const segundo = await indexador.reindexar();
  assert.deepEqual(primeiro.indexados, segundo.indexados);
  assert.deepEqual(primeiro.indexados, { itens: 3, textos: 1, obras: 2, orcamentos: 1, historico: 1 });
  for (const [uid, indice] of servidor.indices) assert.equal(JSON.stringify([...indice.entries()].sort()), antes.get(uid), uid);
});

test("repetir o mesmo evento da fila não duplica documento", async () => {
  const { dados, servidor, indexador } = montar();
  popular(dados);
  await indexador.prepararIndices();
  while (await indexador.passo()) { /* drena */ }
  dados.enfileirar(1); dados.enfileirar(1); dados.enfileirar(1);
  await indexador.passo();
  assert.equal(docs(servidor, "traco_itens").length, 3);
});

test("item que deixou de ser consultável sai do índice", async () => {
  const { dados, servidor, indexador } = montar();
  popular(dados);
  await indexador.prepararIndices();
  while (await indexador.passo()) { /* drena */ }
  dados.itens.get(2)!.consultavel = false;
  dados.itens.delete(3);
  dados.enfileirar(2); dados.enfileirar(3);
  await indexador.passo();
  assert.deepEqual(docs(servidor, "traco_itens").map((d) => d.id), ["1"]);
});

test("obra e orçamento só voltam ao índice quando alterados", async () => {
  const { dados, servidor, indexador } = montar();
  popular(dados);
  await indexador.prepararIndices();
  while (await indexador.passo()) { /* drena */ }
  const escritas = servidor.escritas.length;
  assert.equal(await indexador.passo(), 0);
  assert.equal(servidor.escritas.length, escritas);
  dados.obras[0]!.atualizado = 2;
  dados.obras[0]!.linha.nome = "Renomeada";
  assert.equal(await indexador.passo(), 1);
  assert.equal(servidor.documentos("traco_itens_obras").find((d) => d.id === 10)?.nome, "Renomeada");
});

test("texto relido substitui as partes antigas do documento", async () => {
  const { dados, servidor, indexador } = montar();
  popular(dados);
  await indexador.prepararIndices();
  while (await indexador.passo()) { /* drena */ }
  assert.equal(docs(servidor, "traco_itens_textos").length, 2);
  dados.documentos[0]!.textos = [dados.documentos[0]!.textos[0]!];
  dados.documentos[0]!.lido_em = "t2";
  await indexador.passo();
  assert.deepEqual(docs(servidor, "traco_itens_textos").map((d) => d.id), ["1"]);
});

test("homologação grava só no prefixo próprio e não mexe em nenhum marcador", async () => {
  const { dados, servidor, indexador } = montar("homologacao", "traco_hml");
  popular(dados);
  const fila = structuredClone(dados.fila);
  const marcas = JSON.stringify([dados.obras, dados.orcamentos, dados.documentos, dados.historico]);
  const totais = await indexador.homologar();
  assert.deepEqual(totais, { itens: 3, textos: 2, obras: 2, orcamentos: 1, historico: 1 });
  assert.equal(dados.semeou, 0);
  assert.deepEqual(dados.fila, fila);
  assert.equal(JSON.stringify([dados.obras, dados.orcamentos, dados.documentos, dados.historico]), marcas);
  assert.deepEqual([...servidor.indices.keys()].sort(), [
    "traco_hml", "traco_hml_historico", "traco_hml_obras", "traco_hml_orcamentos", "traco_hml_textos"]);
  assert.deepEqual(servidor.contagemPorEmpresa("traco_hml"), { [A]: 2, [B]: 1 });
  const antes = JSON.stringify([...servidor.indices.get("traco_hml")!.entries()].sort());
  await indexador.homologar();
  assert.equal(JSON.stringify([...servidor.indices.get("traco_hml")!.entries()].sort()), antes);
  await assert.rejects(indexador.passo(), /homologacao/);
});

test("homologação e modo ativo geram os mesmos documentos", async () => {
  const ativo = montar();
  popular(ativo.dados);
  await ativo.indexador.prepararIndices();
  while (await ativo.indexador.passo()) { /* drena */ }
  const hml = montar("homologacao", "traco_hml");
  popular(hml.dados);
  await hml.indexador.homologar();
  for (const sufixo of ["", "_obras", "_orcamentos", "_textos", "_historico"]) {
    const ordenar = (s: ServidorMeiliFalso, uid: string) => JSON.stringify([...s.indices.get(uid)!.entries()].sort());
    assert.equal(ordenar(hml.servidor, `traco_hml${sufixo}`), ordenar(ativo.servidor, `traco_itens${sufixo}`), sufixo);
  }
});

test("drenar processa tudo e termina quando não há pendência", async () => {
  const { dados, servidor, indexador } = montar();
  popular(dados);
  assert.ok(await indexador.drenar(() => true) > 0);
  assert.equal(docs(servidor, "traco_itens").length, 3);
  assert.equal(await indexador.drenar(() => true), 0);
});

test("drenar para quando o chamador pede e propaga falha de dependência", async () => {
  const parado = montar();
  popular(parado.dados);
  assert.equal(await parado.indexador.drenar(() => false), 0);
  assert.deepEqual(parado.servidor.documentos("traco_itens"), []);

  const meili = montar();
  popular(meili.dados);
  meili.servidor.falhasRestantes = 1;
  await assert.rejects(meili.indexador.drenar(() => true), MeiliErro);

  const banco = montar();
  banco.dados.indexarItens = async () => { throw new BancoErro("fora do ar"); };
  await assert.rejects(banco.indexador.drenar(() => true), BancoErro);
});

test("reindexar falha se não esvaziar no prazo", async () => {
  const { dados } = montar();
  popular(dados);
  let agora = 0;
  const lento = new Indexador(dados, indicesFalsos(new ServidorMeiliFalso(), "p"), {
    modo: "ativo", prazoMs: 10, agora: () => (agora += 20), dormir: async () => undefined,
  });
  await assert.rejects(lento.reindexar(), /prazo/);
});
