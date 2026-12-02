import type { AcervoPublico } from "../../acervo/acervo.module";
import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import type { Acervo, Acesso } from "../application/portas";
import { ErroFerramenta, type FiltroPreco } from "../domain/ferramentas";

/** Leituras do acervo pela interface pública do módulo dono, sempre com a empresa do `acesso`. */
export class AcervoDoModulo implements Acervo {
  constructor(private readonly acervo: AcervoPublico) {}

  async obra(ator: Ator, acesso: Acesso, obraId: number) {
    return this.traduzir(() => this.acervo.detalharObra(ator, acesso.empresa, obraId));
  }

  obras(ator: Ator, acesso: Acesso, obraIds: number[]) {
    return this.traduzir(() => this.acervo.compararObras(ator, acesso.empresa, obraIds));
  }

  precos(ator: Ator, acesso: Acesso, filtro: FiltroPreco) {
    return this.traduzir(() => this.acervo.consultarPrecos(ator, acesso.empresa, filtro));
  }

  private async traduzir<T>(consulta: () => Promise<T>) {
    try {
      return await consulta();
    } catch (erro) {
      if (erro instanceof ErroAcesso && erro.status === 404) throw new ErroFerramenta("obra não encontrada na sua empresa");
      if (erro instanceof ErroAcesso && erro.status === 403) throw new ErroFerramenta("sem permissão para esta consulta");
      throw erro;
    }
  }
}
