import { BuscaIndisponivel as BuscaForaDoAr, type BuscaPublica } from "../../busca/busca.module";
import type { Candidatos } from "../application/portas";
import { BuscaIndisponivel, type CampoNumerico } from "../domain/planejamento";

/** Pré-filtro pela interface pública do módulo de busca. */
export class CandidatosDaBusca implements Candidatos {
  constructor(private readonly busca: BuscaPublica) {}

  async selecionar(empresa: string, tipologia: string, medidas: Partial<Record<CampoNumerico, number>>) {
    try {
      return await this.busca.selecionarCandidatos(empresa, tipologia, medidas);
    } catch (erro) {
      if (erro instanceof BuscaForaDoAr) throw new BuscaIndisponivel();
      throw erro;
    }
  }
}
