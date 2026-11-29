import type { Material } from "./tipos";

export type ColunaMaterial =
  | "descricao"
  | "n"
  | "quantidade-media"
  | "quantidade-mediana"
  | "quantidade-moda"
  | "taxa-mediana"
  | "custo-mediana";

export type DirecaoOrdenacao = "asc" | "desc";

type ValorOrdenavel = string | number | null | undefined;

export function normalizarBuscaMaterial(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

export function filtrarMateriais<T extends Material>(
  materiais: readonly T[],
  termo: string,
): T[] {
  const termoNormalizado = normalizarBuscaMaterial(termo).trim();
  if (termoNormalizado.length === 0) return [...materiais];

  return materiais.filter(({ descricao }) =>
    normalizarBuscaMaterial(descricao).includes(termoNormalizado)
  );
}

function valorDaColuna(material: Material, coluna: ColunaMaterial): ValorOrdenavel {
  switch (coluna) {
    case "descricao":
      return material.descricao;
    case "n":
      return material.quantidade.n;
    case "quantidade-media":
      return material.quantidade.media;
    case "quantidade-mediana":
      return material.quantidade.mediana;
    case "quantidade-moda":
      return material.quantidade.moda;
    case "taxa-mediana":
      return material.taxaM2?.mediana;
    case "custo-mediana":
      return material.custo?.mediana;
  }
}

function compararValoresPreenchidos(a: string | number, b: string | number): number {
  if (typeof a === "string" && typeof b === "string") {
    return a.localeCompare(b, "pt-BR", { sensitivity: "base", numeric: true });
  }

  return Number(a) - Number(b);
}

export function ordenarMateriais<T extends Material>(
  materiais: readonly T[],
  coluna: ColunaMaterial,
  direcao: DirecaoOrdenacao,
): T[] {
  return materiais
    .map((material, indiceOriginal) => ({ material, indiceOriginal }))
    .sort((a, b) => {
      const valorA = valorDaColuna(a.material, coluna);
      const valorB = valorDaColuna(b.material, coluna);
      const ausenteA = valorA === null || valorA === undefined;
      const ausenteB = valorB === null || valorB === undefined;

      if (ausenteA && ausenteB) return a.indiceOriginal - b.indiceOriginal;
      if (ausenteA) return 1;
      if (ausenteB) return -1;

      const comparacao = compararValoresPreenchidos(valorA, valorB);
      if (comparacao === 0) return a.indiceOriginal - b.indiceOriginal;
      return direcao === "asc" ? comparacao : -comparacao;
    })
    .map(({ material }) => material);
}
