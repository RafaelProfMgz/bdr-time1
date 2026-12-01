import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { RevisaoLoteService, type AprovacaoDaAba, type RevisaoLoteRepositorio, type RevisaoLoteTransacao } from "./revisao-lote.service";

const ator = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;
const EMPRESA = "00000000-0000-4000-8000-000000000001";
const aba = { documentoId: 3, aba: "Orçamento" };

function montar(opcoes: { detalhe?: object; aprovacao?: { aprovadas: number } } = {}) {
  const permissoes: string[] = [];
  const aprovados: { pedido: AprovacaoDaAba; usuario: string }[] = [];
  const tx: RevisaoLoteTransacao = {
    listar: async () => ({ total: 0, itens: [] }),
    detalhar: async () => ("detalhe" in opcoes ? opcoes.detalhe : { resumo: {} }),
    aprovar: async (pedido, usuario) => {
      aprovados.push({ pedido, usuario });
      return "aprovacao" in opcoes && !opcoes.aprovacao ? undefined
        : { documento_id: pedido.documentoId, aba: pedido.aba, aprovadas: opcoes.aprovacao?.aprovadas ?? 4, ignoradas_com_alerta: 0 };
    },
  };
  const repositorio: RevisaoLoteRepositorio = {
    transacao: async (_ator, empresa, permissao, executar) => {
      assert.equal(empresa, EMPRESA);
      permissoes.push(permissao);
      return executar(tx, { usuarioId: "usuario-1", permissoes: [permissao] });
    },
  };
  return { servico: new RevisaoLoteService(repositorio), permissoes, aprovados };
}

test("listar, detalhar e aprovar exigem insumo:gerenciar", async () => {
  const { servico, permissoes } = montar();
  await servico.listar(ator, EMPRESA, { limite: 10, deslocamento: 0 });
  await servico.detalhar(ator, EMPRESA, aba);
  await servico.aprovar(ator, EMPRESA, { ...aba, incluirAlertas: false });
  assert.deepEqual(permissoes, ["insumo:gerenciar", "insumo:gerenciar", "insumo:gerenciar"]);
});

test("detalhar e aprovar respondem 404 quando a aba não existe na empresa", async () => {
  const { servico } = montar({ detalhe: undefined, aprovacao: undefined });
  const naoEncontrada = (erro: unknown) => erro instanceof ErroAcesso && erro.status === 404 && erro.message === "Aba não encontrada.";
  await assert.rejects(() => servico.detalhar(ator, EMPRESA, aba), naoEncontrada);
  await assert.rejects(() => servico.aprovar(ator, EMPRESA, { ...aba, incluirAlertas: false }), naoEncontrada);
});

test("aprovar repassa o usuário e o pedido ao repositório", async () => {
  const { servico, aprovados } = montar();
  const resultado = await servico.aprovar(ator, EMPRESA, { ...aba, incluirAlertas: true, justificativa: "Conferi as linhas" });
  assert.deepEqual(resultado, { resultado: { documento_id: 3, aba: "Orçamento", aprovadas: 4, ignoradas_com_alerta: 0 } });
  assert.deepEqual(aprovados, [{ pedido: { ...aba, incluirAlertas: true, justificativa: "Conferi as linhas" }, usuario: "usuario-1" }]);
});

test("incluir alertas sem justificativa é recusado sem gravar", async () => {
  const { servico, aprovados } = montar();
  for (const justificativa of [undefined, null, ""]) {
    assert.deepEqual(await servico.aprovar(ator, EMPRESA, { ...aba, incluirAlertas: true, justificativa }),
      { invalida: "Informe a justificativa para aprovar também as linhas com alerta." });
  }
  assert.deepEqual(aprovados, []);
});
