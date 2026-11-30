import type { Ator } from "../../empresa/application/empresa.service";
import type { ContextoTecnico, Ferramenta, Mensagem, ValidarChaves } from "../domain/assistente";
import type {
  AtributosRanking, CampoNumerico, CandidatoRanking, ObraReferencia, ResultadoRanking,
} from "../domain/planejamento";

export interface Acesso {
  empresa: string;
  permissoes: string[];
}

/** Leituras no Postgres, sempre sob a empresa e o RLS do ator. Falha do banco lança `ErroAcesso` 503. */
export interface PlanejamentoDados {
  acessar(ator: Ator, empresa: string | undefined, permissao: string): Promise<Acesso>;
  /** Referências da empresa ativa entre os ids, ordenadas por ano (mais recente primeiro, sem ano no fim) e id. */
  referencias(ator: Ator, acesso: Acesso, ids: number[]): Promise<ObraReferencia[]>;
  tipologias(ator: Ator, acesso: Acesso, limite: number): Promise<string[]>;
  /** Indicadores técnicos e armazéns revisados de cada obra. Obra sem dado não aparece. */
  contextoTecnico(ator: Ator, acesso: Acesso, obraIds: number[]): Promise<Map<number, ContextoTecnico>>;
}

/** Pré-filtro de obras candidatas no índice de busca. Índice fora do ar lança `BuscaIndisponivel`. */
export interface Candidatos {
  selecionar(empresa: string, tipologia: string, medidas: Partial<Record<CampoNumerico, number>>):
    Promise<{ ids: number[]; fatorFaixa: number | null }>;
}

/** Serviço privado de similaridade. Lança `RankingIndisponivel` ou `RankingNaoFinito`; nunca devolve lista vazia no lugar da falha. */
export interface Ranking {
  ranquear(chaves: AtributosRanking, candidatos: CandidatoRanking[]): Promise<ResultadoRanking[]>;
}

export interface ConversaOpcoes {
  forcar?: string;
  maxTokens: number;
}

/** Modelo de linguagem (API Converse do Bedrock). Desligado, fora do ar ou recusando a chamada lança `IaErro`. */
export interface ModeloLinguagem {
  conversar(sistema: string, mensagens: Mensagem[], ferramentas: Ferramenta[] | undefined, opcoes: ConversaOpcoes):
    Promise<{ mensagem: Mensagem; parada: string | undefined }>;
}

export interface ItemOrcado {
  descricao: string;
  unidade: string | null;
  quantidade: string | null;
  obra_nome: string;
  nome_arquivo: string;
}

export interface ParametrosItens {
  texto: string;
  quantidade?: number;
  fornecedor?: string;
  limite: number;
}

/** Itens revisados das planilhas da empresa (busca de itens). Índice fora do ar lança `BuscaIndisponivel`. */
export interface ItensOrcados {
  buscar(ator: Ator, acesso: Acesso, parametros: ParametrosItens):
    Promise<{ itens: ItemOrcado[]; fator_faixa: number | null; fornecedores: string[] | null }>;
}

export interface DependenciasPlanejamento {
  dados: PlanejamentoDados;
  candidatos: Candidatos;
  ranking: Ranking;
  modelo: ModeloLinguagem;
  /** Sem a busca de itens, o assistente não oferece a ferramenta `buscar_itens_orcados`. */
  itens?: ItensOrcados;
  validarChaves: ValidarChaves;
  nomeDoModelo: string;
  avisar?: (mensagem: string) => void;
}
