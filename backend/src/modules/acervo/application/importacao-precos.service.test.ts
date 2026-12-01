import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import type { FornecedorDoCadastro, InsumoDoCatalogo, ValoresDoPreco, VigenciaCadastrada } from "../domain/importacao-precos";
import type { LinhaDoLote } from "../domain/importacao/lote";
import { lerCsv } from "../domain/importacao/csv";
import {
  ImportacaoPrecosService, type ImportacaoPrecosRepositorio, type ImportacaoPrecosTransacao,
} from "./importacao-precos.service";
import type { LoteGuardado, MudancaDaLinha, NovoLote } from "./importacao/lotes";

const ATOR = { uid: "u", usuario: { id: "usuario-1", email: "a@example.test", nome: null }, origem: {} } as Ator;
const FORNECEDOR: FornecedorDoCadastro = { id: "00000000-0000-4000-8000-0000000000f1", razao_social: "Fictícia Ltda", cnpj: "00990022000146" };
const INSUMO: InsumoDoCatalogo = { id: "00000000-0000-4000-8000-0000000000a1", codigo: "0042", descricao: "Cimento", unidade: "saco", categoria: "material" };

type Lote = LoteGuardado & { chave: string; tipo: string };

/** Banco em memória com as mesmas regras de unicidade: lote por chave, vigência por insumo/fornecedor/data, insumo por código. */
class Memoria {
  lotes = new Map<string, Lote>();
  linhas = new Map<string, LinhaDoLote[]>();
  referencias: { id: string; valores: ValoresDoPreco }[] = [];
  insumos: InsumoDoCatalogo[] = [INSUMO];
  vigencias: VigenciaCadastrada[] = [];
  permissoes = ["insumo:gerenciar", "preco:ver"];
  /** Vigência que "outra pessoa" grava no meio da confirmação. */
  intrusa?: VigenciaCadastrada;
  /** Gravações de outras transações: não voltam com o ponto de retorno deste lote. */
  externas: VigenciaCadastrada[] = [];
  desfeitos = 0;

  repositorio(): ImportacaoPrecosRepositorio {
    return {
      transacao: async (_ator, _empresa, permissao, executar) => {
        if (!this.permissoes.includes(permissao)) throw new ErroAcesso(403, "Sem permissão");
        return executar(this.tx(), { usuarioId: ATOR.usuario.id, permissoes: this.permissoes });
      },
    };
  }

  private tx(): ImportacaoPrecosTransacao {
    let ponto = { referencias: this.referencias, insumos: this.insumos, vigencias: this.vigencias };
    return {
      criarLote: async (novo: NovoLote) => {
        const achado = [...this.lotes.values()].find((lote) => lote.chave === novo.chave);
        if (achado) return { id: achado.id, criado: false };
        const id = `00000000-0000-4000-8000-${String(this.lotes.size + 1).padStart(12, "0")}`;
        const { formato, aba, linha_cabecalho, separador, nome_arquivo, sha256, cabecalhos, mapeamento, alertas, chave, tipo } = novo;
        this.lotes.set(id, {
          id, tipo, estado: "em_revisao", formato, aba, linha_cabecalho, separador, nome_arquivo, sha256, cabecalhos, mapeamento, alertas,
          chave, total_linhas: novo.linhas.length, resultado: null, parametros: {}, criado_em: "2026-12-01T00:00:00Z", confirmado_em: null,
        });
        this.linhas.set(id, structuredClone(novo.linhas));
        return { id, criado: true };
      },
      lote: async (tipo, id) => {
        const lote = this.lotes.get(id);
        return lote?.tipo === tipo ? structuredClone(lote) : undefined;
      },
      linhas: async (id) => structuredClone(this.linhas.get(id) ?? []),
      editarLinha: async (id, numero, mudanca: MudancaDaLinha) => {
        const linha = this.linhas.get(id)!.find((l) => l.numero === numero)!;
        if (mudanca.edicoes) linha.edicoes = mudanca.edicoes;
        if (mudanca.excluida !== undefined) linha.excluida = mudanca.excluida;
        if (mudanca.acao !== undefined) linha.acao = mudanca.acao;
        if (mudanca.alvo !== undefined) linha.alvo = mudanca.alvo;
        if (mudanca.decisoes !== undefined) linha.decisoes = mudanca.decisoes;
        return true;
      },
      definirParametros: async (id, parametros) => {
        this.lotes.get(id)!.parametros = structuredClone(parametros);
      },
      limparConferencias: async (id) => {
        for (const linha of this.linhas.get(id)!) delete linha.decisoes?.conferido;
      },
      bloquearConfirmacoes: async () => undefined,
      pontoDeRetorno: async () => {
        ponto = structuredClone({ referencias: this.referencias, insumos: this.insumos, vigencias: this.vigencias });
      },
      desfazerAtePonto: async () => {
        Object.assign(this, ponto);
        this.desfeitos += 1;
      },
      concluirLote: async (id, _usuario, resultado, marcadas) => {
        Object.assign(this.lotes.get(id)!, { estado: "confirmado", resultado, confirmado_em: "2026-12-01T00:00:01Z" });
        for (const marcada of marcadas) Object.assign(this.linhas.get(id)!.find((l) => l.numero === marcada.numero)!, marcada);
      },
      contexto: async (codigos, ids) => {
        const insumos = this.insumos.filter((i) => (i.codigo && codigos.includes(i.codigo)) || ids.includes(i.id));
        return {
          insumos, fornecedores: [FORNECEDOR],
          vigencias: structuredClone(this.vigencias.filter((v) => insumos.some((i) => i.id === v.insumo_id))),
        };
      },
      criarReferencia: async (_lote, valores) => {
        const id = String(this.referencias.length + 1);
        this.referencias.push({ id, valores });
        return id;
      },
      criarInsumo: async (valores) => {
        if (valores.codigo_insumo && this.insumos.some((i) => i.codigo === valores.codigo_insumo)) return undefined;
        const id = `00000000-0000-4000-8000-${String(this.insumos.length + 100).padStart(12, "0")}`;
        this.insumos.push({ id, codigo: valores.codigo_insumo, descricao: valores.descricao!, unidade: valores.unidade!, categoria: valores.categoria! });
        return id;
      },
      criarPrecoFornecedor: async (insumoId, fornecedorId, valores) => {
        if (this.intrusa) {
          this.externas.push(this.intrusa);
          this.intrusa = undefined;
        }
        if ([...this.vigencias, ...this.externas].some((v) => v.insumo_id === insumoId && v.fornecedor_id === fornecedorId && v.vigente_desde === valores.vigente_desde)) {
          return undefined;
        }
        const id = `v-${this.vigencias.length + 1}`;
        this.vigencias.push({ id, insumo_id: insumoId, fornecedor_id: fornecedorId, vigente_desde: valores.vigente_desde!, preco: valores.preco_unitario!, versao: "1" });
        return id;
      },
      substituirPreco: async (existente, valores) => {
        const atual = this.vigencias.find((v) => v.id === existente.id);
        if (!atual || atual.versao !== existente.versao) return false;
        Object.assign(atual, { preco: valores.preco_unitario, versao: String(Number(atual.versao) + 1) });
        return true;
      },
    };
  }
}

const ler = async (_nome: string, conteudo: Buffer) => lerCsv(conteudo, {});
const arquivo = (texto: string) => ({ nome: "precos.csv", conteudo: Buffer.from(texto) });
type Resposta = {
  id: string; estado: string; contagens: { pendentes: number }; pendencias_do_lote: object[];
  categorias: { chave: string; sugestao: string | null }[];
  linhas: { numero: number; status: string; pendente: boolean; valores: ValoresDoPreco; resultado: string | null; conflito: boolean }[];
  resultado: { criados: number; atualizados: number; ignorados: number; excluidas: number } | null;
};

async function criar(servico: ImportacaoPrecosService, modo: "referencia" | "fornecedor", texto: string) {
  const criado = await servico.criar(ATOR, undefined, modo, arquivo(texto), {});
  assert.ok("lote" in criado);
  return criado as { lote: Resposta; criado: boolean };
}

const HISTORICO = "Descrição;Unidade;Preço unitário;Categoria\nCimento;saco;32,50;Material\nPedreiro;h;0;Mão de obra\nAreia;m3;;Material\n";

test("histórico: prévia, parâmetros, correção, conferência do zero e confirmação idempotente", async () => {
  const memoria = new Memoria();
  const servico = new ImportacaoPrecosService(memoria.repositorio(), ler);
  const { lote, criado } = await criar(servico, "referencia", HISTORICO);
  assert.equal(criado, true);
  assert.equal((await criar(servico, "referencia", HISTORICO)).criado, false);
  assert.deepEqual(lote.categorias.map(({ chave, sugestao }) => [chave, sugestao]), [["mao de obra", "mao_de_obra"], ["material", "material"]]);
  assert.match(JSON.stringify(lote.linhas[0]), /escolha a convenção decimal/);

  const pendente = await servico.confirmar(ATOR, undefined, lote.id);
  assert.ok("pendencias" in pendente);
  assert.deepEqual(pendente.pendencias[0], { numero: null, campo: "moeda", mensagem: "Confirme que os valores da tabela estão em reais (BRL)." });

  await servico.definirParametros(ATOR, undefined, lote.id, {
    convencao_decimal: "virgula", moeda: "BRL", categorias: { material: "material", "mao de obra": "mao_de_obra" },
  });
  await servico.editarLinha(ATOR, undefined, lote.id, 4, { valores: { preco_unitario: "4,10" } });
  const antes = await servico.editarLinha(ATOR, undefined, lote.id, 3, { conferido: true });
  assert.ok("lote" in antes);
  assert.equal((antes.lote as Resposta).contagens.pendentes, 0);
  assert.equal(memoria.referencias.length, 0, "nada é publicado antes da confirmação");

  const confirmado = await servico.confirmar(ATOR, undefined, lote.id);
  assert.ok("lote" in confirmado);
  const resposta = confirmado.lote as Resposta;
  assert.deepEqual(resposta.resultado, { criados: 3, atualizados: 0, ignorados: 0, excluidas: 0 });
  assert.deepEqual(memoria.referencias.map((r) => [r.valores.descricao, r.valores.preco_unitario, r.valores.categoria]),
    [["Cimento", "32.5", "material"], ["Pedreiro", "0", "mao_de_obra"], ["Areia", "4.1", "material"]]);
  assert.deepEqual((await servico.confirmar(ATOR, undefined, lote.id) as { lote: Resposta }).lote.resultado, resposta.resultado);
  assert.equal(memoria.referencias.length, 3);
  await assert.rejects(servico.editarLinha(ATOR, undefined, lote.id, 2, { excluida: true }), { status: 409 });
});

test("trocar a convenção decimal desfaz as conferências", async () => {
  const memoria = new Memoria();
  const servico = new ImportacaoPrecosService(memoria.repositorio(), ler);
  const { lote } = await criar(servico, "referencia", "Descrição;Unidade;Preço unitário\nTijolo;mil;1.234\n");
  await servico.definirParametros(ATOR, undefined, lote.id, { convencao_decimal: "virgula" });
  await servico.editarLinha(ATOR, undefined, lote.id, 2, { conferido: true });
  const trocado = await servico.definirParametros(ATOR, undefined, lote.id, { convencao_decimal: "ponto" });
  assert.ok("lote" in trocado);
  assert.equal((trocado.lote as Resposta).linhas[0].valores.preco_unitario, "1.234");
  assert.equal(memoria.linhas.get(lote.id)![0].decisoes?.conferido, undefined);
});

const TABELA = "Código do insumo;Unidade;Preço unitário;Vigente desde\n0042;saco;32,50;01/11/2026\n0042;saco;33,00;01/12/2026\n";

async function loteDeFornecedor(memoria: Memoria, texto = TABELA) {
  const servico = new ImportacaoPrecosService(memoria.repositorio(), ler);
  const { lote } = await criar(servico, "fornecedor", texto);
  await servico.definirParametros(ATOR, undefined, lote.id, { convencao_decimal: "virgula", moeda: "BRL", fornecedor_id: FORNECEDOR.id });
  return { servico, id: lote.id };
}

const vigencia = (preco: string, vigente_desde = "2026-11-01"): VigenciaCadastrada =>
  ({ id: "v-existente", insumo_id: INSUMO.id, fornecedor_id: FORNECEDOR.id, vigente_desde, preco, versao: "1" });

test("fornecedor: cada vigência nova vira um registro; a anterior fica e o mesmo preço é ignorado", async () => {
  const memoria = new Memoria();
  memoria.vigencias.push(vigencia("32.5000"));
  const { servico, id } = await loteDeFornecedor(memoria);
  const confirmado = await servico.confirmar(ATOR, undefined, id) as { lote: Resposta };
  assert.deepEqual(confirmado.lote.resultado, { criados: 1, atualizados: 0, ignorados: 1, excluidas: 0 });
  assert.deepEqual(memoria.vigencias.map((v) => [v.vigente_desde, v.preco]), [["2026-11-01", "32.5000"], ["2026-12-01", "33"]]);
});

test("fornecedor: preço diferente na mesma vigência só é substituído com decisão e justificativa", async () => {
  const memoria = new Memoria();
  memoria.vigencias.push(vigencia("30.0000"));
  const { servico, id } = await loteDeFornecedor(memoria);
  const pendente = await servico.confirmar(ATOR, undefined, id);
  assert.ok("pendencias" in pendente);
  assert.match(pendente.pendencias[0].mensagem, /^Linha 2: já existe outro preço para a mesma vigência/);
  const semMotivo = await servico.editarLinha(ATOR, undefined, id, 2, { acao: "substituir" });
  assert.match(JSON.stringify(semMotivo), /informe a justificativa/);
  await servico.editarLinha(ATOR, undefined, id, 2, { justificativa: "Tabela corrigida pelo fornecedor" });
  const confirmado = await servico.confirmar(ATOR, undefined, id) as { lote: Resposta };
  assert.deepEqual(confirmado.lote.resultado, { criados: 1, atualizados: 1, ignorados: 0, excluidas: 0 });
  assert.equal(memoria.vigencias[0].preco, "32.5");
  assert.match(JSON.stringify(await servico.editarLinha(ATOR, undefined, id, 3, { acao: "manter" }).catch((e) => e)), /409|confirmado/);
});

test("fornecedor: preço alterado depois da revisão volta como pendência", async () => {
  const memoria = new Memoria();
  memoria.vigencias.push(vigencia("30.0000"));
  const { servico, id } = await loteDeFornecedor(memoria);
  await servico.editarLinha(ATOR, undefined, id, 2, { acao: "substituir", justificativa: "Tabela corrigida" });
  memoria.vigencias[0].versao = "2";
  const pendente = await servico.confirmar(ATOR, undefined, id);
  assert.ok("pendencias" in pendente);
  assert.match(pendente.pendencias[0].mensagem, /mudou depois da revisão/);
});

test("fornecedor: vigência gravada por outra pessoa durante a confirmação desfaz o lote inteiro", async () => {
  const memoria = new Memoria();
  const { servico, id } = await loteDeFornecedor(memoria);
  memoria.intrusa = vigencia("31.0000", "2026-12-01");
  const resultado = await servico.confirmar(ATOR, undefined, id);
  assert.ok("pendencias" in resultado);
  assert.deepEqual(resultado.pendencias.map((p) => p.numero), [3]);
  assert.equal(memoria.desfeitos, 1);
  assert.equal(memoria.lotes.get(id)!.estado, "em_revisao");
  assert.deepEqual(memoria.vigencias, [], "a linha 2, já gravada, foi desfeita");
  assert.deepEqual(memoria.externas.map((v) => v.preco), ["31.0000"]);
});

test("fornecedor: insumo novo só com aprovação explícita, criado uma vez para o mesmo código", async () => {
  const memoria = new Memoria();
  const texto = "Código do insumo;Descrição;Unidade;Preço unitário;Categoria;Vigente desde\n"
    + "0777;Areia média;m3;80;Material;01/11/2026\n0777;Areia média;m3;85;Material;01/12/2026\n";
  const { servico, id } = await loteDeFornecedor(memoria, texto);
  await servico.definirParametros(ATOR, undefined, id, { categorias: { material: "material" } });
  assert.ok("pendencias" in await servico.confirmar(ATOR, undefined, id));
  for (const numero of [2, 3]) await servico.editarLinha(ATOR, undefined, id, numero, { insumo: "novo" });
  const confirmado = await servico.confirmar(ATOR, undefined, id) as { lote: Resposta };
  assert.equal(confirmado.lote.resultado?.criados, 2);
  assert.equal(memoria.insumos.filter((i) => i.codigo === "0777").length, 1);
  assert.equal(memoria.vigencias.length, 2);
});

test("sem preco:ver, mesmo com insumo:gerenciar, nada é lido nem gravado", async () => {
  const memoria = new Memoria();
  memoria.permissoes = ["insumo:gerenciar"];
  const servico = new ImportacaoPrecosService(memoria.repositorio(), ler);
  await assert.rejects(servico.criar(ATOR, undefined, "referencia", arquivo(HISTORICO), {}), { status: 403 });
  await assert.rejects(servico.lerArquivo(ATOR, undefined, "referencia", arquivo(HISTORICO), {}), { status: 403 });
  assert.equal(memoria.lotes.size, 0);
});
