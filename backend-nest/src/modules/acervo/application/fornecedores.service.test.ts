import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { FornecedoresService, type FornecedoresRepositorio, type FornecedoresTransacao } from "./fornecedores.service";

const ator = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;
const EMPRESA = "00000000-0000-4000-8000-000000000001";

function montar(opcoes: { permissoes?: string[]; criado?: object | undefined; detalhe?: object | undefined } = {}) {
  const permissoes: string[] = [];
  const criacoes: { cnpj: string | null; usuario: string }[] = [];
  const detalhes: boolean[] = [];
  const tx: FornecedoresTransacao = {
    listar: async () => [],
    detalhar: async (_id, comPrecos) => (detalhes.push(comPrecos), "detalhe" in opcoes ? opcoes.detalhe : { id: "f" }),
    criar: async (_novo, cnpj, usuario) => {
      criacoes.push({ cnpj, usuario });
      return "criado" in opcoes ? opcoes.criado : { id: "f" };
    },
  };
  const repositorio: FornecedoresRepositorio = {
    transacao: async (_ator, _empresa, permissao, executar) => {
      permissoes.push(permissao);
      return executar(tx, { usuarioId: "usuario-1", permissoes: opcoes.permissoes ?? [] });
    },
  };
  return { servico: new FornecedoresService(repositorio), permissoes, criacoes, detalhes };
}

test("listar e detalhar exigem fornecedor:ver; criar exige fornecedor:gerenciar", async () => {
  const { servico, permissoes } = montar();
  await servico.listar(ator, EMPRESA);
  await servico.detalhar(ator, EMPRESA, "f");
  await servico.criar(ator, EMPRESA, { razao_social: "Aço Ltda" });
  assert.deepEqual(permissoes, ["fornecedor:ver", "fornecedor:ver", "fornecedor:gerenciar"]);
});

test("detalhar só mostra preço a quem tem preco:ver", async () => {
  const sem = montar({ permissoes: ["fornecedor:ver"] });
  await sem.servico.detalhar(ator, EMPRESA, "f");
  const com = montar({ permissoes: ["fornecedor:ver", "preco:ver"] });
  await com.servico.detalhar(ator, EMPRESA, "f");
  assert.deepEqual([sem.detalhes, com.detalhes], [[false], [true]]);
});

test("detalhar fornecedor de outra empresa ou inexistente devolve 404", async () => {
  const { servico } = montar({ detalhe: undefined });
  await assert.rejects(() => servico.detalhar(ator, EMPRESA, "f"),
    (erro) => erro instanceof ErroAcesso && erro.status === 404 && erro.message === "Fornecedor não encontrado.");
});

test("criar normaliza o CNPJ para dígitos antes de gravar", async () => {
  const { servico, criacoes } = montar();
  assert.deepEqual(await servico.criar(ator, EMPRESA, { razao_social: "Aço Ltda", cnpj: "11.222.333/0001-81" }),
    { fornecedor: { id: "f" } });
  assert.deepEqual(criacoes, [{ cnpj: "11222333000181", usuario: "usuario-1" }]);
});

test("criar sem CNPJ, ou com texto sem dígitos, grava cnpj nulo", async () => {
  const { servico, criacoes } = montar();
  await servico.criar(ator, EMPRESA, { razao_social: "Aço Ltda" });
  await servico.criar(ator, EMPRESA, { razao_social: "Aço Ltda", cnpj: "sem número" });
  assert.deepEqual(criacoes.map(({ cnpj }) => cnpj), [null, null]);
});

test("criar com CNPJ inválido devolve a mensagem do legado e não grava", async () => {
  const { servico, criacoes } = montar();
  assert.deepEqual(await servico.criar(ator, EMPRESA, { razao_social: "Aço Ltda", cnpj: "11222333000182" }),
    { invalido: "CNPJ inválido: confira os dígitos." });
  assert.deepEqual(criacoes, []);
});

test("criar com CNPJ já cadastrado na empresa devolve 409", async () => {
  const { servico } = montar({ criado: undefined });
  await assert.rejects(() => servico.criar(ator, EMPRESA, { razao_social: "Aço Ltda", cnpj: "11222333000181" }),
    (erro) => erro instanceof ErroAcesso && erro.status === 409 && erro.message === "Já existe um fornecedor com este CNPJ.");
});
