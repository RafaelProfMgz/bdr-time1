/** Valor esperado de um campo no gabarito; `null` = lacuna (o documento não traz o campo e a extração deve deixá-lo vazio). */
export type Esperado = { valor: string; unidade: string | null } | null;

/** Por documento, o valor de cada campo avaliado. */
export type Gabarito = Record<string, Record<string, Esperado>>;

export interface Divergencia {
  documento: string;
  campo: string;
  esperado: Esperado;
  extraido: Esperado;
}

export interface Qualidade {
  campos: number;
  corretos: number;
  lacunas: number;
  lacunasSinalizadas: number;
  /** % dos campos presentes no gabarito extraídos com valor e unidade certos; `null` sem campos presentes. */
  pctCorretos: number | null;
  /** % das lacunas do gabarito que a extração deixou vazias; `null` sem lacunas. */
  pctLacunasSinalizadas: number | null;
  divergencias: Divergencia[];
}

function pct(parte: number, total: number): number | null {
  return total ? Math.round((parte / total) * 1000) / 10 : null;
}

function igual(a: Esperado, b: Esperado): boolean {
  if (a === null || b === null) return a === b;
  return a.valor === b.valor && a.unidade === b.unidade;
}

/** Compara a extração com o gabarito. Campo fora do gabarito não conta; campo do gabarito não extraído vale `null`. */
export function avaliar(gabarito: Gabarito, extraido: Gabarito): Qualidade {
  const q: Qualidade = {
    campos: 0, corretos: 0, lacunas: 0, lacunasSinalizadas: 0, pctCorretos: null, pctLacunasSinalizadas: null, divergencias: [],
  };
  for (const [documento, campos] of Object.entries(gabarito)) {
    for (const [campo, esperado] of Object.entries(campos)) {
      const obtido = extraido[documento]?.[campo] ?? null;
      const acertou = igual(esperado, obtido);
      if (esperado === null) {
        q.lacunas++;
        if (acertou) q.lacunasSinalizadas++;
      } else {
        q.campos++;
        if (acertou) q.corretos++;
      }
      if (!acertou) q.divergencias.push({ documento, campo, esperado, extraido: obtido });
    }
  }
  q.pctCorretos = pct(q.corretos, q.campos);
  q.pctLacunasSinalizadas = pct(q.lacunasSinalizadas, q.lacunas);
  return q;
}
