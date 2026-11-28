import { ROTULOS } from "@/lib/extracao";
import type { ChavesPedido, Obra, ObraSemelhante } from "@/lib/tipos";

// Ranking por similaridade (M9), no mesmo desenho que o backend vai usar com scikit-learn:
// filtro por tipologia, padronização (StandardScaler) com pesos por campo e distância
// euclidiana que ignora campos vazios (nan_euclidean_distances), sem imputar lacunas.

type CampoNumerico = "area" | "capacidade" | "comprimento" | "largura" | "altura";

const PESOS: Record<CampoNumerico, number> = {
  area: 2,
  capacidade: 2,
  comprimento: 1,
  largura: 1,
  altura: 1,
};
const PESO_FUNDACAO = 1;
const PESO_UF = 0.5;
export const LIMITE_RESULTADOS = 8;

function media(v: number[]) {
  return v.reduce((s, x) => s + x, 0) / v.length;
}

function desvio(v: number[], m: number) {
  const d = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length);
  return d > 0 ? d : 1;
}

export function temChaveComparavel(chaves: ChavesPedido): boolean {
  return (
    (Object.keys(PESOS) as CampoNumerico[]).some((c) => chaves[c] !== null) ||
    chaves.fundacao !== null ||
    chaves.uf !== null
  );
}

export function ranquear(chaves: ChavesPedido, acervo: Obra[]): ObraSemelhante[] {
  const candidatos = acervo.filter((o) => o.tipologia === chaves.tipologia);
  const campos = Object.keys(PESOS) as CampoNumerico[];

  // Escala ajustada só nos candidatos, como o StandardScaler.fit().
  const escala = new Map<CampoNumerico, { m: number; s: number }>();
  for (const c of campos) {
    const valores = candidatos.flatMap((o) => (o[c] === null ? [] : [o[c] as number]));
    if (valores.length > 0) {
      const m = media(valores);
      escala.set(c, { m, s: desvio(valores, m) });
    }
  }

  const resultado: ObraSemelhante[] = [];
  for (const obra of candidatos) {
    let soma = 0;
    let pesoPresente = 0;
    let pesoPedido = 0;
    const comparados: ObraSemelhante["comparados"] = [];
    const ausentes: string[] = [];

    for (const c of campos) {
      const q = chaves[c];
      if (q === null) continue;
      pesoPedido += PESOS[c];
      const o = obra[c];
      const e = escala.get(c);
      if (o === null || !e) {
        ausentes.push(ROTULOS[c]);
        continue;
      }
      pesoPresente += PESOS[c];
      soma += PESOS[c] * ((q - o) / e.s) ** 2;
      comparados.push({ campo: ROTULOS[c], diferencaPct: q === 0 ? 0 : ((o - q) / q) * 100 });
    }

    if (chaves.fundacao !== null) {
      pesoPedido += PESO_FUNDACAO;
      if (obra.fundacao === null) ausentes.push(ROTULOS.fundacao);
      else {
        pesoPresente += PESO_FUNDACAO;
        soma += PESO_FUNDACAO * (obra.fundacao === chaves.fundacao ? 0 : 1);
      }
    }
    if (chaves.uf !== null) {
      pesoPedido += PESO_UF;
      if (obra.uf === null) ausentes.push(ROTULOS.uf);
      else {
        pesoPresente += PESO_UF;
        soma += PESO_UF * (obra.uf === chaves.uf ? 0 : 1);
      }
    }

    if (pesoPresente === 0) continue; // nada em comum para comparar
    const distancia = Math.sqrt((pesoPedido / pesoPresente) * soma);
    resultado.push({
      obra,
      similaridade: Math.round(100 * Math.exp(-distancia / 2)),
      comparados,
      ausentes,
    });
  }

  return resultado.sort((a, b) => b.similaridade - a.similaridade).slice(0, LIMITE_RESULTADOS);
}
