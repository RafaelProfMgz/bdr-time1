import type { Documento } from "../domain/documentos";
import type { Indice } from "../domain/indices";

/** Falha de dependência: o ciclo é adiado e repetido, como no legado. */
export class ErroTransitorio extends Error {}

export class MeiliErro extends ErroTransitorio {
  constructor(mensagem: string, readonly naoEncontrado = false) {
    super(mensagem);
  }
}

export class BancoErro extends ErroTransitorio {}

/** Um índice do Meilisearch. `caminhoIndice` é `/indexes/<uid>`; os caminhos são absolutos como no legado. */
export interface Meili {
  readonly uid: string;
  readonly caminhoIndice: string;
  requisicao(metodo: string, caminho: string, dados?: unknown): Promise<Record<string, unknown>>;
  /** Envia a escrita e espera a tarefa terminar com sucesso. */
  escrever(metodo: string, caminho: string, dados?: unknown): Promise<void>;
}

export type Indices = Record<Indice, Meili>;

export interface Pendentes {
  itens: number;
  textos: number;
  obras: number;
  orcamentos: number;
  historico: number;
}

export type FonteVarredura = "itens" | "textos" | "obras" | "orcamentos";

export interface Pagina {
  documentos: Documento[];
  /** Cursor da próxima página; `null` quando não há mais. */
  proximo: string | null;
}

/** Lado PostgreSQL do indexador. Cada `indexar*` é uma transação: grava no Meili e só então limpa o marcador. */
export interface DadosIndexacao {
  /** Antes de criar o índice de itens: grava na fila os itens consultáveis ainda não enfileirados. */
  semearItensPendentes(): Promise<void>;
  indexarItens(escrever: (documentos: Documento[], removidos: string[]) => Promise<void>): Promise<number>;
  indexarAlterados(tipo: "obra" | "orcamento", escrever: (documentos: Documento[]) => Promise<void>): Promise<number>;
  indexarTextos(escrever: (documentoId: number, documentos: Documento[]) => Promise<void>): Promise<number>;
  indexarHistorico(escrever: (documentos: Documento[]) => Promise<void>, lote?: number): Promise<number>;
  /** Marca tudo como não indexado. Devolve quanto ficou pendente. */
  marcarTudo(): Promise<Pendentes>;
  pendentes(): Promise<Pendentes>;
  /** Leitura sem marcadores, em ordem de id, para o índice de homologação. */
  varrer(fonte: FonteVarredura, apos: string | null, limite: number): Promise<Pagina>;
  varrerHistorico(tabela: string, apos: string | null, limite: number): Promise<Pagina>;
}
