import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import type { CampoFornecedor, FornecedorDaPlanilha, FornecedorExistente } from "../domain/importacao-fornecedores";
import type { LinhaDoLote } from "../domain/importacao/lote";
import { lerCsv } from "../domain/importacao/csv";
import {
  ImportacaoFornecedoresService, type ImportacaoFornecedoresRepositorio, type ImportacaoFornecedoresTransacao,
} from "./importacao-fornecedores.service";
import type { LoteGuardado, MudancaDaLinha, NovoLote } from "./importacao/lotes";

const ATOR = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;

/** Banco em memória com as mesmas regras de unicidade: lote por chave, fornecedor por CNPJ. */
class Memoria {
  lotes = new Map<string, LoteGuardado & { chave: string }>();
  linhas = new Map<string, LinhaDoLote[]>();
  fornecedores: FornecedorExistente[] = [];
  permissoes: string[] = ["fornecedor:gerenciar"];
  /** Fornecedor que "outra pessoa" cadastra no meio da gravação. */
  intruso?: FornecedorExistente;
  desfeitos = 0;
  versao = 0;

  repositorio(): ImportacaoFornecedoresRepositorio {
    return {
      transacao: async (_ator, _empresa, permissao, executar) => {
        if (!this.permissoes.includes(permissao)) throw new ErroAcesso(403, "Sem permissão");
        const copia = structuredClone({ lotes: [...this.lotes], linhas: [...this.linhas], fornecedores: this.fornecedores });
        try {
          return await executar(this.tx(), { usuarioId: ATOR.usuario.id, permissoes: this.permissoes });
        } catch (erro) {
          this.lotes = new Map(copia.lotes);
          this.linhas = new Map(copia.linhas);
          this.fornecedores = copia.fornecedores;
          throw erro;
        }
      },
    };
  }

  private tx(): ImportacaoFornecedoresTransacao {
    let ponto: FornecedorExistente[] = [];
    return {
      criarLote: async (novo: NovoLote) => {
        const achado = [...this.lotes.values()].find((lote) => lote.chave === novo.chave);
        if (achado) return { id: achado.id, criado: false };
        const id = `00000000-0000-4000-8000-${String(this.lotes.size + 1).padStart(12, "0")}`;
        const { formato, aba, linha_cabecalho, separador, nome_arquivo, sha256, cabecalhos, mapeamento, alertas, chave } = novo;
        this.lotes.set(id, {
          id, estado: "em_revisao", formato, aba, linha_cabecalho, separador, nome_arquivo, sha256, cabecalhos, mapeamento, alertas, chave,
          total_linhas: novo.linhas.length, resultado: null, parametros: {}, criado_em: "2026-12-01T00:00:00Z", confirmado_em: null,
        });
        this.linhas.set(id, structuredClone(novo.linhas));
        return { id, criado: true };
      },
      lote: async (_tipo, id) => this.lotes.get(id),
      linhas: async (id) => structuredClone(this.linhas.get(id) ?? []),
      editarLinha: async (id, numero, mudanca: MudancaDaLinha) => {
        const linha = this.linhas.get(id)!.find((l) => l.numero === numero)!;
        if (mudanca.edicoes) linha.edicoes = mudanca.edicoes;
        if (mudanca.excluida !== undefined) linha.excluida = mudanca.excluida;
        if (mudanca.acao !== undefined) linha.acao = mudanca.acao;
        if (mudanca.alvo !== undefined) linha.alvo = mudanca.alvo;
        return true;
      },
      definirParametros: async () => undefined,
      bloquearConfirmacoes: async () => undefined,
      pontoDeRetorno: async () => {
        ponto = structuredClone(this.fornecedores);
      },
      desfazerAtePonto: async () => {
        this.fornecedores = ponto;
        this.desfeitos += 1;
      },
      concluirLote: async (id, _usuario, resultado, marcadas) => {
        const lote = this.lotes.get(id)!;
        Object.assign(lote, { estado: "confirmado", resultado, confirmado_em: "2026-12-01T00:00:01Z" });
        for (const marcada of marcadas) Object.assign(this.linhas.get(id)!.find((l) => l.numero === marcada.numero)!, marcada);
      },
      fornecedores: async () => structuredClone(this.fornecedores),
      criarFornecedor: async (valores: FornecedorDaPlanilha) => {
        if (this.intruso) {
          this.fornecedores.push(this.intruso);
          this.intruso = undefined;
        }
        if (valores.cnpj && this.fornecedores.some((f) => f.cnpj === valores.cnpj)) return undefined;
        const id = `f-${this.fornecedores.length + 1}`;
        this.fornecedores.push({ ...valores, razao_social: valores.razao_social!, ativo: valores.ativo ?? true, id, versao: `v${++this.versao}` });
        return id;
      },
      atualizarFornecedor: async (existente, campos: CampoFornecedor[], valores) => {
        const atual = this.fornecedores.find((f) => f.id === existente.id);
        if (!atual || atual.versao !== existente.versao) return false;
        for (const campo of campos) Object.assign(atual, { [campo]: valores[campo] });
        atual.versao = `v${++this.versao}`;
        return true;
      },
    };
  }
}

const CSV = Buffer.from([
  "Razão social;CNPJ;Cidade;UF",
  "Novo Exemplo Ltda;00.990.011/0001-66;Curitiba;pr",
  "Duplicado Exemplo;11.444.777/0001-61;;",
  ";;Sem nome;",
].join("\n"));

function montar() {
  const memoria = new Memoria();
  memoria.fornecedores.push({
    id: "f-0", razao_social: "Cadastrado Exemplo", nome_fantasia: null, cnpj: "11444777000161", contato: null, email: null,
    telefone: null, cidade: "Londrina", uf: "PR", ativo: true, versao: "v0",
  });
  return { memoria, servico: new ImportacaoFornecedoresService(memoria.repositorio(), async (_nome, conteudo, opcoes) => lerCsv(conteudo, opcoes)) };
}

type Lote = { id: string; estado: string; contagens: Record<string, number>; resultado: Record<string, number> | null;
  linhas: { numero: number; status: string; pendente: boolean; resultado: string | null; valores: Record<string, unknown> }[] };
const comoLote = (resultado: object) => (resultado as { lote: Lote }).lote;
const arquivo = (conteudo = CSV) => ({ nome: "fornecedores.csv", conteudo });

test("leitura sugere o mapeamento e não guarda nada", async () => {
  const { memoria, servico } = montar();
  const leitura = await servico.lerArquivo(ATOR, undefined, arquivo(), {});
  assert.equal(leitura.separador, ";");
  assert.equal(leitura.total_linhas, 3);
  assert.deepEqual(leitura.mapeamento, {
    razao_social: 0, nome_fantasia: null, cnpj: 1, contato: null, email: null, telefone: null, cidade: 2, uf: 3, ativo: null,
  });
  assert.equal(memoria.lotes.size, 0);
});

test("sem fornecedor:gerenciar nem lê o arquivo", async () => {
  const { memoria, servico } = montar();
  memoria.permissoes = ["fornecedor:ver"];
  await assert.rejects(servico.lerArquivo(ATOR, undefined, arquivo(Buffer.from("x")), {}), (e) => e instanceof ErroAcesso && e.status === 403);
  await assert.rejects(servico.criar(ATOR, undefined, arquivo(), {}), (e) => e instanceof ErroAcesso && e.status === 403);
});

test("mapeamento sem razão social é recusado", async () => {
  const { servico } = montar();
  const resultado = await servico.criar(ATOR, undefined, arquivo(), {}, { cnpj: 1 });
  assert.deepEqual(resultado, { mapeamentoInvalido: [{ campo: "razao_social", mensagem: "Associe uma coluna a Razão social." }] });
});

test("fluxo completo: prévia, pendências, correção, escolha do duplicado, confirmação idempotente", async () => {
  const { memoria, servico } = montar();
  const criado = await servico.criar(ATOR, undefined, arquivo(), {});
  assert.equal((criado as { criado: boolean }).criado, true);
  const lote = comoLote(criado);
  assert.deepEqual(lote.linhas.map((l) => [l.numero, l.status, l.pendente]), [[2, "novo", false], [3, "duplicado", true], [4, "erro", true]]);
  assert.deepEqual(memoria.fornecedores.map((f) => f.id), ["f-0"], "nada entra no cadastro antes da confirmação");

  const mesmo = await servico.criar(ATOR, undefined, arquivo(), {});
  assert.deepEqual([(mesmo as { criado: boolean }).criado, comoLote(mesmo).id], [false, lote.id]);

  const bloqueado = await servico.confirmar(ATOR, undefined, lote.id);
  assert.deepEqual((bloqueado as { pendencias: { numero: number; mensagem: string }[] }).pendencias.map((p) => p.mensagem), [
    "Linha 3: o CNPJ já está cadastrado em \"Cadastrado Exemplo\": escolha ignorar a linha ou atualizar o cadastro.",
    "Linha 4: razão social não informada.",
  ]);
  assert.equal(memoria.fornecedores.length, 1);

  const naoDuplicado = await servico.editarLinha(ATOR, undefined, lote.id, 2, { acao: "atualizar" });
  assert.match((naoDuplicado as { invalido: string }).invalido, /^Linha 2: só uma linha com CNPJ já cadastrado/);
  await servico.editarLinha(ATOR, undefined, lote.id, 3, { acao: "atualizar" });
  const corrigido = comoLote(await servico.editarLinha(ATOR, undefined, lote.id, 4, { valores: { razao_social: "Corrigido Exemplo" } }));
  assert.deepEqual(corrigido.linhas.map((l) => l.status), ["novo", "duplicado", "novo"]);
  assert.equal(corrigido.contagens.pendentes, 0);
  await assert.rejects(servico.editarLinha(ATOR, undefined, lote.id, 99, { excluida: true }), (e) => e instanceof ErroAcesso && e.status === 404);

  const confirmado = comoLote(await servico.confirmar(ATOR, undefined, lote.id));
  assert.equal(confirmado.estado, "confirmado");
  assert.deepEqual(confirmado.resultado, { criados: 2, atualizados: 1, ignorados: 0, excluidas: 0 });
  assert.deepEqual(confirmado.linhas.map((l) => l.resultado), ["criado", "atualizado", "criado"]);
  const atualizado = memoria.fornecedores.find((f) => f.id === "f-0")!;
  assert.deepEqual([atualizado.razao_social, atualizado.cidade, atualizado.uf], ["Duplicado Exemplo", "Londrina", "PR"], "vazio não apaga");
  assert.equal(memoria.fornecedores.find((f) => f.cnpj === "00990011000166")?.uf, "PR");

  const denovo = comoLote(await servico.confirmar(ATOR, undefined, lote.id));
  assert.deepEqual(denovo.resultado, confirmado.resultado);
  assert.equal(memoria.fornecedores.length, 3, "confirmar de novo não duplica");
  const reenviado = comoLote(await servico.criar(ATOR, undefined, arquivo(), {}));
  assert.deepEqual([reenviado.id, reenviado.estado], [lote.id, "confirmado"]);
  await assert.rejects(servico.editarLinha(ATOR, undefined, lote.id, 2, { excluida: true }), (e) => e instanceof ErroAcesso && e.status === 409);
});

test("excluir e ignorar não gravam nada e entram na contagem", async () => {
  const { memoria, servico } = montar();
  const { id } = comoLote(await servico.criar(ATOR, undefined, arquivo(), {}));
  await servico.editarLinha(ATOR, undefined, id, 3, { acao: "ignorar" });
  await servico.editarLinha(ATOR, undefined, id, 4, { excluida: true });
  const lote = comoLote(await servico.confirmar(ATOR, undefined, id));
  assert.deepEqual(lote.resultado, { criados: 1, atualizados: 0, ignorados: 1, excluidas: 1 });
  assert.equal(memoria.fornecedores.find((f) => f.id === "f-0")?.razao_social, "Cadastrado Exemplo");
});

test("conflito na gravação desfaz o lote inteiro e devolve as linhas para revisar", async () => {
  const { memoria, servico } = montar();
  const { id } = comoLote(await servico.criar(ATOR, undefined, arquivo(), {}));
  await servico.editarLinha(ATOR, undefined, id, 3, { acao: "ignorar" });
  await servico.editarLinha(ATOR, undefined, id, 4, { valores: { razao_social: "Outro Exemplo", cnpj: "00.990.022/0001-46" } });
  memoria.intruso = { ...memoria.fornecedores[0], id: "f-intruso", cnpj: "00990022000146", razao_social: "Outra pessoa", versao: "vi" };
  const resultado = await servico.confirmar(ATOR, undefined, id);
  assert.deepEqual((resultado as { pendencias: { numero: number }[] }).pendencias.map((p) => p.numero), [4]);
  assert.equal(memoria.desfeitos, 1);
  assert.equal(memoria.fornecedores.some((f) => f.cnpj === "00990011000166"), false, "a linha 2 também foi desfeita");
  assert.equal(memoria.lotes.get(id)?.estado, "em_revisao");
});

test("cadastro alterado depois da escolha de atualizar volta como pendência", async () => {
  const { memoria, servico } = montar();
  const { id } = comoLote(await servico.criar(ATOR, undefined, arquivo(), {}));
  await servico.editarLinha(ATOR, undefined, id, 3, { acao: "atualizar" });
  await servico.editarLinha(ATOR, undefined, id, 4, { excluida: true });
  memoria.fornecedores[0].versao = "alterado-por-outra-pessoa";
  const resultado = await servico.confirmar(ATOR, undefined, id);
  assert.match((resultado as { pendencias: { mensagem: string }[] }).pendencias[0].mensagem, /^Linha 3: o cadastro de "Cadastrado Exemplo" mudou/);
  await servico.editarLinha(ATOR, undefined, id, 3, { acao: "atualizar" });
  assert.equal(comoLote(await servico.confirmar(ATOR, undefined, id)).resultado?.atualizados, 1);
});

test("lote de outro tipo ou inexistente é 404", async () => {
  const { servico } = montar();
  await assert.rejects(servico.detalhar(ATOR, undefined, "00000000-0000-4000-8000-000000000099"),
    (e) => e instanceof ErroAcesso && e.status === 404);
});
