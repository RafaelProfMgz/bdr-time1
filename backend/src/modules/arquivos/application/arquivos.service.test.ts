import assert from "node:assert/strict";
import { test } from "node:test";
import { ErroAcesso } from "../../empresa/domain/acesso";
import type { NovoArquivo } from "../domain/arquivo";
import { ArquivosService, type Leitura } from "./arquivos.service";
import { ArmazenamentoFalso, ATOR, BancoFalso } from "./dobles";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FORNECEDOR = "11111111-2222-4333-8444-555555555555";
const SHA = "a".repeat(64);
const TODAS = ["projeto:ver", "projeto:importar"];

function montar() {
  const banco = new BancoFalso();
  banco.permissoes = { [A]: TODAS, [B]: TODAS };
  banco.entidade(A, "obra", "7");
  banco.entidade(A, "fornecedor", FORNECEDOR);
  banco.entidade(B, "obra", "8");
  const s3 = new ArmazenamentoFalso();
  return { banco, s3, servico: new ArquivosService(banco, s3) };
}

const novo = (extras: Partial<NovoArquivo> = {}): NovoArquivo => ({
  nome_arquivo: "Pasta/Planta.PDF", tamanho_bytes: 10, sha256: SHA, content_type: "application/pdf",
  entidade: "obra", entidade_id: "7", disciplina: null, ...extras,
});
const lido = <T>(valor: T): (() => Leitura<T>) => () => ({ ok: true, valor });

async function codigo(promessa: Promise<unknown>) {
  try {
    await promessa;
  } catch (erro) {
    assert.ok(erro instanceof ErroAcesso, String(erro));
    return [erro.status, erro.message];
  }
  assert.fail("devia falhar");
}

test("registrar cria o documento pela chave do conteúdo, vincula e devolve a URL de envio", async () => {
  const { banco, servico } = montar();
  const resposta = await servico.registrar(ATOR, A, lido(novo()));
  assert.ok("ok" in resposta);
  const { arquivo, upload_url, ja_existia } = resposta.ok;
  assert.equal(ja_existia, false);
  assert.equal(arquivo.status, "na_fila");
  assert.equal(arquivo.nome_arquivo, "Planta.PDF");
  assert.equal(arquivo.extensao, "pdf");
  assert.equal(arquivo.s3_key, `empresas/${A}/arquivos/${SHA}.pdf`);
  assert.equal(upload_url, `https://s3.test/put/empresas/${A}/arquivos/${SHA}.pdf?ct=application/pdf`);
  assert.deepEqual(banco.vinculos.map(({ entidade, id, usuario }) => [entidade, id, usuario]), [["obra", "7", ATOR.usuario.id]]);
  assert.equal(banco.obrasDosDocumentos.get(arquivo.id), "7");
});

test("registrar usa a empresa do vínculo na chave mesmo sem o header X-Empresa-Id", async () => {
  const { banco, servico } = montar();
  banco.permissoes = { [A]: TODAS };
  const resposta = await servico.registrar(ATOR, undefined, lido(novo({ content_type: null })));
  assert.ok("ok" in resposta);
  assert.equal(resposta.ok.arquivo.s3_key, `empresas/${A}/arquivos/${SHA}.pdf`);
  assert.equal(resposta.ok.upload_url, `https://s3.test/put/empresas/${A}/arquivos/${SHA}.pdf?ct=`);
});

test("registrar sem extensão usa a chave sem sufixo e arquivo sem nome vira 'arquivo'", async () => {
  const { servico } = montar();
  const resposta = await servico.registrar(ATOR, A, lido(novo({ nome_arquivo: "dir/", disciplina: "" })));
  assert.ok("ok" in resposta);
  assert.deepEqual(
    [resposta.ok.arquivo.nome_arquivo, resposta.ok.arquivo.extensao, resposta.ok.arquivo.s3_key, resposta.ok.arquivo.disciplina],
    ["dir", null, `empresas/${A}/arquivos/${SHA}`, null],
  );
});

test("o mesmo conteúdo só ganha o vínculo; pendente ainda recebe URL de envio, concluído não", async () => {
  const { banco, servico } = montar();
  const primeira = await servico.registrar(ATOR, A, lido(novo()));
  assert.ok("ok" in primeira);
  const segunda = await servico.registrar(ATOR, A, lido(novo({ entidade: "fornecedor", entidade_id: FORNECEDOR.toUpperCase() })));
  assert.ok("ok" in segunda);
  assert.equal(segunda.ok.arquivo.id, primeira.ok.arquivo.id);
  assert.equal(segunda.ok.ja_existia, true);
  assert.ok(segunda.ok.upload_url);
  assert.equal(banco.documentos.length, 1);
  assert.deepEqual(banco.vinculos.map(({ entidade, id }) => [entidade, id]), [["obra", "7"], ["fornecedor", FORNECEDOR]]);

  banco.documentos[0].status = "concluido";
  const terceira = await servico.registrar(ATOR, A, lido(novo()));
  assert.ok("ok" in terceira);
  assert.deepEqual([terceira.ok.upload_url, terceira.ok.ja_existia, banco.vinculos.length], [null, true, 2]);
});

test("registrar não vincula entidade inexistente, inválida ou de outra empresa", async () => {
  const { banco, servico } = montar();
  for (const extras of [{ entidade_id: "8" }, { entidade_id: "x" }, { entidade_id: "0" }, { entidade: "orcamento" as const }]) {
    assert.deepEqual(
      await codigo(servico.registrar(ATOR, A, lido(novo(extras)))),
      [404, "Registro não encontrado para vincular o arquivo."], JSON.stringify(extras),
    );
  }
  assert.deepEqual([banco.documentos.length, banco.vinculos.length], [0, 0]);
});

test("registrar exige projeto:importar antes de ler o corpo e devolve o 422 do corpo inválido", async () => {
  const { banco, servico } = montar();
  banco.permissoes[A] = ["projeto:ver"];
  let leu = false;
  const ler = (): Leitura<NovoArquivo> => {
    leu = true;
    return { ok: false, detail: [{ type: "missing" }] };
  };
  assert.deepEqual(await codigo(servico.registrar(ATOR, A, ler)), [403, "Sem permissão"]);
  assert.equal(leu, false);
  banco.permissoes[A] = TODAS;
  assert.deepEqual(await servico.registrar(ATOR, A, ler), { invalido: [{ type: "missing" }] });
});

test("confirmar marca concluído quando o objeto existe com o tamanho declarado", async () => {
  const { banco, s3, servico } = montar();
  const pendente = banco.documento(A, { status: "na_fila", tamanho_bytes: "10", s3_key: "k/1" });
  s3.objetos.set("k/1", 10);
  const resposta = await servico.confirmar(ATOR, A, lido(pendente.id));
  assert.ok("ok" in resposta);
  assert.deepEqual([resposta.ok.id, resposta.ok.status, resposta.ok.s3_key], [pendente.id, "concluido", "k/1"]);
  assert.equal(pendente.status, "concluido");
});

test("confirmar responde 409 sem objeto ou com tamanho diferente, e o status não muda", async () => {
  const { banco, s3, servico } = montar();
  const pendente = banco.documento(A, { status: "na_fila", tamanho_bytes: "10", s3_key: "k/1" });
  const mensagem = [409, "O envio do arquivo ainda não terminou."];
  assert.deepEqual(await codigo(servico.confirmar(ATOR, A, lido(pendente.id))), mensagem);
  s3.objetos.set("k/1", 11);
  assert.deepEqual(await codigo(servico.confirmar(ATOR, A, lido(pendente.id))), mensagem);
  assert.equal(pendente.status, "na_fila");
});

test("confirmar sem tamanho declarado aceita qualquer tamanho do objeto", async () => {
  const { banco, s3, servico } = montar();
  const sem = banco.documento(A, { status: "na_fila", tamanho_bytes: null, s3_key: "k/2" });
  const zero = banco.documento(A, { status: "na_fila", tamanho_bytes: "0", s3_key: "k/3" });
  s3.objetos.set("k/2", 123).set("k/3", 5);
  for (const { id } of [sem, zero]) {
    const resposta = await servico.confirmar(ATOR, A, lido(id));
    assert.ok("ok" in resposta);
    assert.equal(resposta.ok.status, "concluido");
  }
});

test("confirmar de novo devolve o arquivo sem consultar o S3", async () => {
  const { banco, s3, servico } = montar();
  const concluido = banco.documento(A, { status: "concluido" });
  const resposta = await servico.confirmar(ATOR, A, lido(concluido.id));
  assert.ok("ok" in resposta);
  assert.equal(resposta.ok.status, "concluido");
  assert.deepEqual(s3.chamadas, []);
});

test("confirmar não trata falha do S3 como envio incompleto", async () => {
  const { banco, s3, servico } = montar();
  const pendente = banco.documento(A, { status: "na_fila", s3_key: "k/1" });
  s3.falha = new Error("S3 fora do ar");
  await assert.rejects(servico.confirmar(ATOR, A, lido(pendente.id)), /S3 fora do ar/);
  assert.equal(pendente.status, "na_fila");
});

test("documento de outra empresa responde 404 em confirmar e na URL", async () => {
  const { banco, servico } = montar();
  const deB = banco.documento(B, { status: "na_fila" });
  const mensagem = [404, "Arquivo não encontrado."];
  assert.deepEqual(await codigo(servico.confirmar(ATOR, A, lido(deB.id))), mensagem);
  assert.deepEqual(await codigo(servico.urlDeLeitura(ATOR, A, lido(deB.id))), mensagem);
  assert.deepEqual(await codigo(servico.confirmar(ATOR, A, lido("999"))), mensagem);
});

test("URL de leitura expira em 300 s e só sai de documento concluído com cópia no S3", async () => {
  const { banco, servico } = montar();
  const bom = banco.documento(A, { s3_key: `empresas/${A}/arquivos/x.pdf` });
  assert.deepEqual(await servico.urlDeLeitura(ATOR, A, lido(bom.id)), {
    ok: { url: `https://s3.test/get/empresas/${A}/arquivos/x.pdf?exp=300`, expira_em_segundos: 300 },
  });
  const mensagem = [409, "Arquivo sem cópia disponível para abrir."];
  const pendente = banco.documento(A, { status: "na_fila" });
  const local = banco.documento(A, { s3_key: "local/obra/a.pdf" });
  for (const { id } of [pendente, local]) assert.deepEqual(await codigo(servico.urlDeLeitura(ATOR, A, lido(id))), mensagem);
  for (const status of ["processando", "erro", "superado"]) {
    const outro = banco.documento(A, { status });
    assert.deepEqual(await codigo(servico.urlDeLeitura(ATOR, A, lido(outro.id))), mensagem, status);
  }
});

test("listar traz os vinculados e, para obra, os documentos importados da pasta, do mais novo ao mais antigo", async () => {
  const { banco, servico } = montar();
  const vinculado = banco.documento(A, { criado_em: "2026-11-01T00:00:00Z" });
  banco.vinculos.push({ empresa: A, documento: vinculado.id, entidade: "obra", id: "7", usuario: ATOR.usuario.id });
  const importado = banco.documento(A, { criado_em: "2026-11-02T00:00:00Z" });
  banco.obrasDosDocumentos.set(importado.id, "7");
  banco.documento(A);
  const deFornecedor = banco.documento(A);
  banco.vinculos.push({ empresa: A, documento: deFornecedor.id, entidade: "fornecedor", id: FORNECEDOR, usuario: ATOR.usuario.id });

  const obra = await servico.listar(ATOR, A, lido({ entidade: "obra" as const, entidade_id: "7" }));
  assert.ok("ok" in obra);
  assert.deepEqual(obra.ok.map(({ id }) => id), [importado.id, vinculado.id]);
  const fornecedor = await servico.listar(ATOR, A, lido({ entidade: "fornecedor" as const, entidade_id: FORNECEDOR }));
  assert.ok("ok" in fornecedor);
  assert.deepEqual(fornecedor.ok.map(({ id }) => id), [deFornecedor.id]);
});

test("listar responde 404 para entidade de outra empresa e exige projeto:ver", async () => {
  const { banco, servico } = montar();
  assert.deepEqual(await codigo(servico.listar(ATOR, A, lido({ entidade: "obra" as const, entidade_id: "8" }))), [404, "Registro não encontrado."]);
  assert.deepEqual(await codigo(servico.listar(ATOR, A, lido({ entidade: "obra" as const, entidade_id: "abc" }))), [404, "Registro não encontrado."]);
  banco.permissoes[A] = ["projeto:importar"];
  assert.deepEqual(await codigo(servico.listar(ATOR, A, lido({ entidade: "obra" as const, entidade_id: "7" }))), [403, "Sem permissão"]);
  assert.deepEqual(await codigo(servico.urlDeLeitura(ATOR, A, lido("1"))), [403, "Sem permissão"]);
});
