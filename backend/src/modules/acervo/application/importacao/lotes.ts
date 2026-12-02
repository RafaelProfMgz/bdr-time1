import type { LeituraDoLote, LinhaDoLote, EstadoLote } from "../../domain/importacao/lote";
import type { Mapeamento } from "../../domain/importacao/mapeamento";
import type { OpcoesLeitura, Tabela } from "../../domain/importacao/planilha";

export type LeitorDePlanilha = (nome: string, conteudo: Buffer, opcoes: OpcoesLeitura) => Promise<Tabela>;

export interface ArquivoDaImportacao {
  nome: string;
  conteudo: Buffer;
}

export interface ResultadoDoLote {
  criados: number;
  atualizados: number;
  ignorados: number;
  excluidas: number;
}

export interface LoteGuardado extends LeituraDoLote {
  id: string;
  estado: EstadoLote;
  nome_arquivo: string;
  sha256: string;
  cabecalhos: (string | null)[];
  mapeamento: Mapeamento;
  alertas: string[];
  total_linhas: number;
  resultado: ResultadoDoLote | null;
  /** Escolhas do revisor para o lote inteiro, próprias de cada tipo. */
  parametros: Record<string, unknown>;
  criado_em: string;
  confirmado_em: string | null;
}

export interface NovoLote extends LeituraDoLote {
  tipo: string;
  chave: string;
  nome_arquivo: string;
  arquivo: Buffer;
  sha256: string;
  cabecalhos: (string | null)[];
  mapeamento: Mapeamento;
  alertas: string[];
  linhas: LinhaDoLote[];
}

export interface MudancaDaLinha {
  edicoes?: Record<string, string | null>;
  excluida?: boolean;
  acao?: string | null;
  alvo?: { id: string; versao: string } | null;
  decisoes?: Record<string, unknown>;
}

/** Origem gravada na auditoria de cada fornecedor criado ou atualizado pela importação. */
export interface OrigemDaLinha {
  importacao_lote_id: string;
  nome_arquivo: string;
  aba: string | null;
  linha: number;
}

/** Operações do lote de importação, comuns a todos os tipos (motor reaproveitável). */
export interface LotesTransacao {
  criarLote(novo: NovoLote, usuarioId: string): Promise<{ id: string; criado: boolean }>;
  lote(tipo: string, id: string, bloquear?: boolean): Promise<LoteGuardado | undefined>;
  linhas(loteId: string): Promise<LinhaDoLote[]>;
  editarLinha(loteId: string, numero: number, mudanca: MudancaDaLinha): Promise<boolean>;
  definirParametros(loteId: string, parametros: Record<string, unknown>): Promise<void>;
  /** Serializa as confirmações do mesmo tipo na empresa até o fim da transação. */
  bloquearConfirmacoes(tipo: string): Promise<void>;
  /** Ponto de retorno antes da gravação: um conflito desfaz tudo o que o lote gravou. */
  pontoDeRetorno(): Promise<void>;
  desfazerAtePonto(): Promise<void>;
  concluirLote(loteId: string, usuarioId: string, resultado: ResultadoDoLote,
    linhas: { numero: number; resultado: string; entidade_id: string | null }[]): Promise<void>;
}

export interface Pendencia {
  numero: number;
  campo: string | null;
  mensagem: string;
}
