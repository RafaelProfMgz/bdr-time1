import type { Ator } from "../../empresa/application/empresa.service";

export type Consulta =
  | { tipo: "obras" | "referencias" | "armazens" | "propostas" }
  | { tipo: "referencias-das-obras"; ids: number[] }
  | { tipo: "obra"; id: number; offset: number }
  | { tipo: "referencia" | "historico" | "propostas-da-obra"; id: number }
  | { tipo: "armazem"; id: string }
  | { tipo: "quantitativos" | "planilha"; id: number; busca?: string; limite: number; deslocamento: number;
      fonte?: "orcamento" | "mc_total" | "custo_sienge" }
  | { tipo: "orcamentos"; limite: number }
  | { tipo: "orcamento"; id: string };

export interface AcervoLeitura {
  consultar(ator: Ator, empresa: string | undefined, permissao: string, consulta: Consulta): Promise<unknown>;
}

export class AcervoService {
  constructor(private readonly leitura: AcervoLeitura) {}

  consultar(ator: Ator, empresa: string | undefined, consulta: Consulta) {
    const comercial = ["propostas", "orcamentos", "orcamento"].includes(consulta.tipo);
    return this.leitura.consultar(ator, empresa, comercial ? "orcamento:ver" : "obra:ver", consulta);
  }
}
