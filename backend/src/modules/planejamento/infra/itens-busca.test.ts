import assert from "node:assert/strict";
import { test } from "node:test";
import { BuscaIndisponivel as BuscaForaDoAr, BuscaPublica } from "../../busca/busca.module";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { BuscaIndisponivel } from "../domain/planejamento";
import { ATOR, EMPRESA_A } from "../application/dobles";
import { ItensDaBusca } from "./itens-busca";

class BuscaFalsa extends BuscaPublica {
  readonly chamadas: unknown[][] = [];
  falha?: Error;
  selecionarCandidatos(): never { throw new Error("não usado"); }
  invalidar(): never { throw new Error("não usado"); }
  async buscarItens(...args: Parameters<BuscaPublica["buscarItens"]>) {
    this.chamadas.push(args);
    if (this.falha) throw this.falha;
    return { itens: [{ descricao: "Concreto fck 30", unidade: "m3", quantidade: "12.5000", obra_nome: "Obra", nome_arquivo: "a.xlsx" }], fator_faixa: 1.5, fornecedores: null };
  }
}

const ACESSO = { empresa: EMPRESA_A, permissoes: ["projeto:ver"] };
const PARAMETROS = { texto: "concreto", quantidade: 10, limite: 10 };

test("itens vêm da interface pública da busca, com ator, acesso e parâmetros do assistente", async () => {
  const busca = new BuscaFalsa();
  const r = await new ItensDaBusca(busca).buscar(ATOR, ACESSO, PARAMETROS);
  assert.deepEqual(busca.chamadas, [[ATOR, ACESSO, PARAMETROS]]);
  assert.equal(r.itens[0].descricao, "Concreto fck 30");
  assert.equal(r.fator_faixa, 1.5);
});

test("busca fora do ar vira BuscaIndisponivel do Planejar; outros erros seguem", async () => {
  const busca = new BuscaFalsa();
  busca.falha = new BuscaForaDoAr();
  await assert.rejects(new ItensDaBusca(busca).buscar(ATOR, ACESSO, PARAMETROS), BuscaIndisponivel);
  busca.falha = new ErroAcesso(403, "Sem permissão");
  await assert.rejects(new ItensDaBusca(busca).buscar(ATOR, ACESSO, PARAMETROS), ErroAcesso);
});
