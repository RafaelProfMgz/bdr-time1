import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import type { PlanoRevisao, PrecoAtual } from "../domain/preco";
import { PrecosService, type PrecosRepositorio, type PrecosTransacao } from "./precos.service";

const ator = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;
const EMPRESA = "00000000-0000-4000-8000-000000000001";
const atual: PrecoAtual = {
  id: "7", status: "pendente", descricao: "Cimento", unidade: "saco", preco_unitario: "32.5000", centro_custo_codigo: null,
};

function montar(opcoes: { atual?: PrecoAtual; detalhe?: object } = {}) {
  const chamadas: string[] = [];
  const permissoes: string[] = [];
  const aplicados: { plano: PlanoRevisao; usuario: string }[] = [];
  const tx: PrecosTransacao = {
    listar: async () => (chamadas.push("listar"), { total: 0, itens: [] }),
    consultarReferencias: async () => (chamadas.push("consultarReferencias"), { precos: [], truncado: false }),
    detalhar: async () => (chamadas.push("detalhar"), "detalhe" in opcoes ? opcoes.detalhe : { id: 7 }),
    bloquear: async () => (chamadas.push("bloquear"), "atual" in opcoes ? opcoes.atual : atual),
    aplicar: async (_atual, plano, usuario) => { chamadas.push("aplicar"); aplicados.push({ plano, usuario }); },
  };
  const repositorio: PrecosRepositorio = {
    transacao: async (_ator, empresa, permissao, executar) => {
      assert.equal(empresa, EMPRESA);
      permissoes.push(permissao);
      return executar(tx, { usuarioId: "usuario-1", permissoes: [permissao] });
    },
  };
  return { servico: new PrecosService(repositorio), chamadas, permissoes, aplicados };
}

test("listar e detalhar exigem preco:ver; revisar exige insumo:gerenciar", async () => {
  const { servico, permissoes } = montar();
  await servico.listar(ator, EMPRESA, { limite: 10, deslocamento: 0 });
  await servico.detalhar(ator, EMPRESA, "7");
  await servico.revisar(ator, EMPRESA, "7", { acao: "aprovar" });
  assert.deepEqual(permissoes, ["preco:ver", "preco:ver", "insumo:gerenciar"]);
});

test("consultarReferencias exige preco:ver", async () => {
  const { servico, permissoes, chamadas } = montar();
  await servico.consultarReferencias(ator, EMPRESA, { busca: "cimento", limite: 5 });
  assert.deepEqual(permissoes, ["preco:ver"]);
  assert.deepEqual(chamadas, ["consultarReferencias"]);
});

test("detalhar devolve 404 quando o preço não existe na empresa", async () => {
  const { servico } = montar({ detalhe: undefined });
  await assert.rejects(() => servico.detalhar(ator, EMPRESA, "7"),
    (erro) => erro instanceof ErroAcesso && erro.status === 404 && erro.message === "Preço não encontrado.");
});

test("revisar trava a linha, aplica o plano com o usuário e relê o detalhe", async () => {
  const { servico, chamadas, aplicados } = montar();
  const resultado = await servico.revisar(ator, EMPRESA, "7", { acao: "aprovar" });
  assert.deepEqual(resultado, { preco: { id: 7 } });
  assert.deepEqual(chamadas, ["bloquear", "aplicar", "detalhar"]);
  assert.equal(aplicados[0].usuario, "usuario-1");
  assert.equal(aplicados[0].plano.status, "aprovado");
});

test("corrigir devolve o preço enviado como o legado: sem escala do banco e com a representação do Decimal", async () => {
  const { servico, aplicados } = montar({ detalhe: { id: 7, preco_unitario: "12.3457", status: "corrigido" } });
  const revisao = (preco_unitario: string) => ({ acao: "corrigir" as const, justificativa: "Conferido", correcao: { preco_unitario } });
  assert.deepEqual(await servico.revisar(ator, EMPRESA, "7", revisao("12.345678")),
    { preco: { id: 7, preco_unitario: "12.345678", status: "corrigido" } });
  assert.deepEqual(await servico.revisar(ator, EMPRESA, "7", revisao("1e3")),
    { preco: { id: 7, preco_unitario: "1E+3", status: "corrigido" } });
  assert.deepEqual(aplicados.map(({ plano }) => [plano.mudancas.preco_unitario, plano.depois.preco_unitario]),
    [["12.345678", "12.345678"], ["1E+3", "1E+3"]]);
});

test("corrigir outro campo mantém o preço relido do banco", async () => {
  const { servico } = montar({ detalhe: { id: 7, preco_unitario: "32.5000" } });
  assert.deepEqual(await servico.revisar(ator, EMPRESA, "7", { acao: "corrigir", justificativa: "Conferido", correcao: { unidade: "kg", preco_unitario: "32.50" } }),
    { preco: { id: 7, preco_unitario: "32.5000" } });
});

test("revisar inválida devolve a mensagem e não grava", async () => {
  const { servico, chamadas } = montar();
  assert.deepEqual(await servico.revisar(ator, EMPRESA, "7", { acao: "rejeitar" }),
    { invalida: "Informe a justificativa para corrigir ou rejeitar." });
  assert.deepEqual(chamadas, ["bloquear"]);
});

test("revisar preço inexistente devolve 404 sem gravar", async () => {
  const { servico, chamadas } = montar({ atual: undefined });
  await assert.rejects(() => servico.revisar(ator, EMPRESA, "7", { acao: "aprovar" }),
    (erro) => erro instanceof ErroAcesso && erro.status === 404);
  assert.deepEqual(chamadas, ["bloquear"]);
});

test("revisão repetida com os mesmos valores é recusada na segunda vez", async () => {
  let estado: PrecoAtual = { ...atual };
  const repositorio: PrecosRepositorio = {
    transacao: (_a, _e, _p, executar) => executar({
      consultarReferencias: async () => ({ precos: [], truncado: false }),
      listar: async () => ({}),
      detalhar: async () => ({ ...estado }),
      bloquear: async () => ({ ...estado }),
      aplicar: async (_atual, plano) => { estado = { ...estado, ...plano.mudancas, status: plano.status }; },
    }, { usuarioId: "usuario-1", permissoes: [] }),
  };
  const servico = new PrecosService(repositorio);
  const pedido = { acao: "corrigir", justificativa: "Conferido", correcao: { unidade: "kg" } } as const;
  assert.ok("preco" in await servico.revisar(ator, EMPRESA, "7", pedido));
  assert.deepEqual(await servico.revisar(ator, EMPRESA, "7", pedido),
    { invalida: "Informe ao menos um valor diferente do atual para corrigir." });
  assert.equal(estado.unidade, "kg");
});
