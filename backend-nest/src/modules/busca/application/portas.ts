import type { Ator } from "../../empresa/application/empresa.service";
import type { Acesso, Indice, ItemEncontrado, OrcamentoResumo, TextoEncontrado } from "../domain/busca";

export interface Meili {
  /** POST /indexes/{índice}/search. Falha de comunicação ou resposta inválida lança `BuscaIndisponivel`. */
  buscar(indice: Indice, corpo: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export interface FiltroItens {
  obraId?: number;
  insumoId?: string;
  mostrarInsumo: boolean;
}

/** Leituras no Postgres, sempre sob a empresa e o RLS do ator. */
export interface BuscaDados {
  acessar(ator: Ator, empresa: string | undefined, permissao: string): Promise<Acesso>;
  fornecedores(ator: Ator, acesso: Acesso, termo: string): Promise<{ nomes: string[]; insumos: string[] }>;
  itens(ator: Ator, acesso: Acesso, ids: number[], filtro: FiltroItens): Promise<Map<number, ItemEncontrado>>;
  textos(ator: Ator, acesso: Acesso, ids: number[], obraId?: number): Promise<Map<number, Omit<TextoEncontrado, "trecho">>>;
  orcamentos(ator: Ator, acesso: Acesso, ids: string[], limite: number): Promise<OrcamentoResumo[]>;
}
