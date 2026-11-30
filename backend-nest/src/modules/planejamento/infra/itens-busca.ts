import type { Ator } from "../../empresa/application/empresa.service";
import { BuscaIndisponivel as BuscaForaDoAr, type BuscaPublica } from "../../busca/busca.module";
import type { Acesso, ItensOrcados, ParametrosItens } from "../application/portas";
import { BuscaIndisponivel } from "../domain/planejamento";

/** Itens revisados pela interface pública do módulo de busca (empresa do `acesso`, confirmação no Postgres sob o RLS do ator). */
export class ItensDaBusca implements ItensOrcados {
  constructor(private readonly busca: BuscaPublica) {}

  async buscar(ator: Ator, acesso: Acesso, parametros: ParametrosItens) {
    try {
      return await this.busca.buscarItens(ator, acesso, parametros);
    } catch (erro) {
      if (erro instanceof BuscaForaDoAr) throw new BuscaIndisponivel();
      throw erro;
    }
  }
}
