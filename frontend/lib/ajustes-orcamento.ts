import type { Estatistica, Material } from "./tipos";

export type AjusteMaterial = {
  incluir: boolean;
  estQtd: Estatistica;
  estCusto: Estatistica;
  /** Texto digitado pelo orçamentista; undefined usa a sugestão estatística. */
  qtdTexto?: string;
  custoTexto?: string;
};

export type MapaAjustes = Record<string, AjusteMaterial>;
export type MaterialIdentificavel = Pick<Material, "chave" | "descricao">;

export const AJUSTE_PADRAO: AjusteMaterial = {
  incluir: true,
  estQtd: "mediana",
  estCusto: "mediana",
};

export function diferencaMateriais(
  anteriores: readonly MaterialIdentificavel[],
  atuais: readonly MaterialIdentificavel[],
): { novos: MaterialIdentificavel[]; removidos: MaterialIdentificavel[] } {
  const chavesAnteriores = new Set(anteriores.map(({ chave }) => chave));
  const chavesAtuais = new Set(atuais.map(({ chave }) => chave));

  return {
    novos: atuais.filter(({ chave }) => !chavesAnteriores.has(chave)),
    removidos: anteriores.filter(({ chave }) => !chavesAtuais.has(chave)),
  };
}

export function temAlteracoesNaoSalvas(
  ajustes: Readonly<MapaAjustes>,
  nome: string,
  nomeInicial: string,
): boolean {
  if (nome !== nomeInicial) return true;

  return Object.values(ajustes).some((ajuste) =>
    ajuste.incluir !== AJUSTE_PADRAO.incluir
    || ajuste.estQtd !== AJUSTE_PADRAO.estQtd
    || ajuste.estCusto !== AJUSTE_PADRAO.estCusto
    || ajuste.qtdTexto !== undefined
    || ajuste.custoTexto !== undefined
  );
}
