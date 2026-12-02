import type { Ator } from "../../empresa/application/empresa.service";
import { BASELINE, CAMPOS_DA_OBRA, CAMPOS_EXTRAIDOS, percentual } from "../domain/painel";

export interface ContagensDoPainel {
  obras: number;
  campos: Record<string, number>;
  itens: number;
  unidades_conhecidas: number;
  itens_com_fonte: number;
  campos_extraidos: number;
  campos_com_fonte: number;
  revisados: number;
  pendentes: number;
  rejeitados: number;
}

export interface PainelRepositorio {
  contar(ator: Ator, empresa: string | undefined, permissao: string): Promise<ContagensDoPainel>;
}

const PERMISSAO = "obra:ver";

export class PainelService {
  constructor(private readonly repositorio: PainelRepositorio) {}

  async consultar(ator: Ator, empresa: string | undefined) {
    const c = await this.repositorio.contar(ator, empresa, PERMISSAO);
    const comFonte = c.itens_com_fonte + c.campos_com_fonte;
    const registros = c.itens + c.campos_extraidos;
    const revisaveis = c.revisados + c.pendentes + c.rejeitados;
    return {
      obras: c.obras,
      cobertura_campos: [...CAMPOS_DA_OBRA, ...CAMPOS_EXTRAIDOS].map((campo) => ({
        campo, obras: c.campos[campo] ?? 0, percentual: percentual(c.campos[campo] ?? 0, c.obras),
      })),
      unidades: { total: c.itens, conhecidas: c.unidades_conhecidas, percentual: percentual(c.unidades_conhecidas, c.itens) },
      fonte: { total: registros, com_fonte: comFonte, percentual: percentual(comFonte, registros) },
      revisao: {
        total: revisaveis, revisados: c.revisados, pendentes: c.pendentes, rejeitados: c.rejeitados,
        percentual: percentual(c.revisados, revisaveis),
      },
      baseline: BASELINE,
    };
  }
}
