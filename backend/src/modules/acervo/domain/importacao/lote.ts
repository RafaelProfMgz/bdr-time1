import { createHash } from "node:crypto";
import { mapeamentoCompleto, type CampoImportavel, type Mapeamento } from "./mapeamento";
import type { CelulaLida, Formato, Separador, Tabela } from "./planilha";

export type Nivel = "erro" | "alerta";
export interface Mensagem {
  nivel: Nivel;
  campo: string | null;
  mensagem: string;
}

export type StatusLinha = "novo" | "duplicado" | "erro" | "alerta" | "excluida";
export type EstadoLote = "em_revisao" | "confirmado";

/** Leitura efetiva do arquivo: o que define, com o arquivo e o mapeamento, se duas importações são a mesma. */
export interface LeituraDoLote {
  formato: Formato;
  aba: string | null;
  linha_cabecalho: number;
  separador: Separador | null;
}

/** Linha guardada no lote: células originais dos campos mapeados e as edições feitas na prévia. */
export interface LinhaDoLote {
  numero: number;
  celulas: Record<string, CelulaLida | null>;
  edicoes: Record<string, string | null>;
  excluida: boolean;
  acao: string | null;
  alvo: { id: string; versao: string } | null;
  /** Decisões do revisor que não são valores de campo (conferência, vínculos escolhidos), próprias de cada tipo. */
  decisoes?: Record<string, unknown>;
  resultado: string | null;
  entidade_id: string | null;
}

export const sha256 = (dados: Buffer | string) => createHash("sha256").update(dados).digest("hex");

/** Chave de idempotência: mesmo tipo, mesmo arquivo (hash), mesma leitura e mesmo mapeamento. */
export function chaveDoLote(tipo: string, hashArquivo: string, leitura: LeituraDoLote, mapeamento: Mapeamento, campos: CampoImportavel[]) {
  const { formato, aba, linha_cabecalho, separador } = leitura;
  return sha256(JSON.stringify([tipo, hashArquivo, formato, aba, linha_cabecalho, separador, mapeamentoCompleto(mapeamento, campos)]));
}

/** Linhas do lote a partir da tabela lida: só as células dos campos mapeados, sem edições. */
export function linhasDoLote(tabela: Tabela, mapeamento: Mapeamento): LinhaDoLote[] {
  const mapeados = Object.entries(mapeamento).filter((par): par is [string, number] => par[1] !== null);
  return tabela.linhas.map(({ numero, celulas }) => ({
    numero,
    celulas: Object.fromEntries(mapeados.map(([campo, coluna]) => [campo, celulas[coluna] ?? null])),
    edicoes: {}, excluida: false, acao: null, alvo: null, resultado: null, entidade_id: null,
  }));
}

/** Valor do campo para interpretar: a edição da prévia, quando houver, vale como texto digitado. */
export function fonteDoCampo(linha: Pick<LinhaDoLote, "celulas" | "edicoes">, campo: string): CelulaLida | null {
  if (Object.hasOwn(linha.edicoes, campo)) {
    const editado = linha.edicoes[campo];
    return editado === null || editado.trim() === "" ? null : { tipo: "texto", texto: editado };
  }
  return linha.celulas[campo] ?? null;
}

export const prefixo = (numero: number) => `Linha ${numero}:`;

export interface Contagens {
  total: number;
  novos: number;
  duplicados: number;
  erros: number;
  alertas: number;
  excluidas: number;
  pendentes: number;
}

export function contar(linhas: { status: StatusLinha; pendente: boolean }[]): Contagens {
  const de = (status: StatusLinha) => linhas.filter((linha) => linha.status === status).length;
  return {
    total: linhas.length, novos: de("novo"), duplicados: de("duplicado"), erros: de("erro"), alertas: de("alerta"),
    excluidas: de("excluida"), pendentes: linhas.filter((linha) => linha.pendente).length,
  };
}
