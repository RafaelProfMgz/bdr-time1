import type { ResumoEstatistico } from "@/lib/tipos";

/**
 * Média, mediana e moda (M12). A moda é calculada sobre valores arredondados
 * a `casasModa` casas; se nenhum valor se repete, a moda é null ("sem moda").
 * Empate entre modas: fica a menor, para o resultado ser determinístico.
 */
export function resumir(valores: number[], casasModa: number): ResumoEstatistico | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const n = ordenados.length;
  const media = ordenados.reduce((s, v) => s + v, 0) / n;
  const meio = Math.floor(n / 2);
  const mediana = n % 2 === 1 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2;

  const fator = 10 ** casasModa;
  const contagem = new Map<number, number>();
  for (const v of ordenados) {
    const chave = Math.round(v * fator);
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }
  let moda: number | null = null;
  let maior = 1;
  for (const [chave, qtd] of contagem) {
    if (qtd > maior) {
      maior = qtd;
      moda = chave / fator;
    }
  }

  return { n, media, mediana, moda, min: ordenados[0], max: ordenados[n - 1] };
}

export function valorDaEstatistica(
  r: ResumoEstatistico,
  e: "media" | "mediana" | "moda",
): number | null {
  if (e === "media") return r.media;
  if (e === "mediana") return r.mediana;
  return r.moda;
}

export const NOME_ESTATISTICA = {
  media: "Média",
  mediana: "Mediana",
  moda: "Moda",
} as const;
