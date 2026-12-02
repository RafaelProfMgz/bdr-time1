import {
  ReferenciaSinapiAusente, validarBusca, validarComposicao,
  type ComposicaoAberta, type ParametrosBusca, type ParametrosComposicao, type Referencia, type ReferenciaValida,
  type ResultadoBusca,
} from "../domain/sinapi";
import type { ChaveReferencia, SinapiDados } from "./portas";

export class SinapiService {
  constructor(private readonly dados: SinapiDados) {}

  async buscar(parametros: ParametrosBusca): Promise<ResultadoBusca> {
    const busca = validarBusca(parametros);
    const referencia = await this.resolver(busca.referencia);
    const itens = await this.dados.buscar(chave(referencia), busca.tipo, busca.criterio, busca.limite);
    return { referencia, itens };
  }

  /** null quando a referência existe mas não tem a composição. */
  async abrirComposicao(parametros: ParametrosComposicao): Promise<ComposicaoAberta | null> {
    const { referencia: pedida, codigo } = validarComposicao(parametros);
    const referencia = await this.resolver(pedida);
    const achada = await this.dados.composicao(chave(referencia), codigo);
    return achada ? { referencia, ...achada } : null;
  }

  private async resolver({ uf, regime, mes }: ReferenciaValida): Promise<Referencia> {
    const referencia = await this.dados.referencia(uf, regime, mes);
    if (!referencia) throw new ReferenciaSinapiAusente(uf, regime, mes);
    return referencia;
  }
}

function chave({ uf, regime, mes }: Referencia): ChaveReferencia {
  return { uf, regime, mes };
}
