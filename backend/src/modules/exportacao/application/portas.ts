import type { Ator } from "../../empresa/application/empresa.service";
import type { ReferenciaRevisada } from "../domain/exportacao";

export interface Acesso {
  empresa: string;
  permissoes: string[];
}

/** Leituras no Postgres, sempre sob a empresa e o RLS do ator. */
export interface ExportacaoDados {
  acessar(ator: Ator, empresa: string | undefined, permissao: string): Promise<Acesso>;
  /** Só itens aprovados ou corrigidos, de documentos não superados, da empresa ativa. O que não passa não volta. */
  itensRevisados(ator: Ator, acesso: Acesso, ids: string[]): Promise<Map<string, ReferenciaRevisada>>;
}
