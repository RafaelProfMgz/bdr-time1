export type OrcamentoVisivel<T extends { total: unknown }> = T | Omit<T, "total">;

type ItemPosicionado<T> = {
  item: T;
  indice: number;
};

function limiteInteiroNaoNegativo(limite: number): number {
  if (!Number.isFinite(limite) || limite <= 0) return 0;
  return Math.floor(limite);
}

function instanteValido(valor: string): number | null {
  const instante = Date.parse(valor);
  return Number.isFinite(instante) ? instante : null;
}

function anoValido(valor: number | null): number | null {
  return Number.isInteger(valor) && Number(valor) > 0 ? Number(valor) : null;
}

export function ultimosPorData<T extends { criado_em: string }>(
  itens: readonly T[],
  limite: number,
): T[] {
  const quantidade = limiteInteiroNaoNegativo(limite);

  return itens
    .map((item, indice): ItemPosicionado<T> => ({ item, indice }))
    .sort((a, b) => {
      const instanteA = instanteValido(a.item.criado_em);
      const instanteB = instanteValido(b.item.criado_em);

      if (instanteA === null && instanteB === null) return a.indice - b.indice;
      if (instanteA === null) return 1;
      if (instanteB === null) return -1;
      if (instanteA === instanteB) return a.indice - b.indice;
      return instanteB - instanteA;
    })
    .slice(0, quantidade)
    .map(({ item }) => item);
}

export function obrasRecentes<T extends { ano: number | null }>(
  itens: readonly T[],
  limite: number,
): T[] {
  const quantidade = limiteInteiroNaoNegativo(limite);

  return itens
    .map((item, indice): ItemPosicionado<T> => ({ item, indice }))
    .sort((a, b) => {
      const anoA = anoValido(a.item.ano);
      const anoB = anoValido(b.item.ano);

      if (anoA === null && anoB === null) return a.indice - b.indice;
      if (anoA === null) return 1;
      if (anoB === null) return -1;
      if (anoA === anoB) return a.indice - b.indice;
      return anoB - anoA;
    })
    .slice(0, quantidade)
    .map(({ item }) => item);
}

export function orcamentosVisiveis<T extends { total: unknown }>(
  itens: readonly T[],
  podeVerPrecos: boolean,
): OrcamentoVisivel<T>[] {
  return itens.map((item) => {
    if (podeVerPrecos) return { ...item };

    return Object.fromEntries(
      Object.entries(item).filter(([chave]) => chave !== "total"),
    ) as Omit<T, "total">;
  });
}
