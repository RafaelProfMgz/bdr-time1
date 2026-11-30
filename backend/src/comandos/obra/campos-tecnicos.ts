import { lerDecimal, normalizarTexto, type Decimal } from "./decimal";
import { strip } from "./texto";

/** Campo técnico achado no texto, com o trecho de origem. Nasce `pendente`. */
export interface Campo {
  campo: string;
  valor: string;
  unidade: string | null;
  trecho: string;
  pagina: number | null;
}

export type Parte = readonly [pagina: number | null, texto: string];

const FIM_DE_PALAVRA = String.raw`(?![\p{L}\p{N}_])`;

const PADROES_TECNICOS: readonly (readonly [string, RegExp, string])[] = [
  ["capacidade_sacas", /capacidade de\s*([\d.]+(?:,\d+)?)\s*sacas/iu, "sc"],
  [
    "diametro_silo",
    new RegExp(String.raw`silo(?:[^.;]|\.(?=\d)){0,60}?di[aâ]metro\s*Ø?\s*=?\s*([\d.]+,\d+|\d+)\s*m${FIM_DE_PALAVRA}`, "iu"),
    "m",
  ],
  ["area_casa_maquinas", /Casa de M[aá]quinas\s*([\d.]+,\d+|\d+)\s*m²\s*em planta/iu, "m²"],
  ["vazao_secador", /Secador\s*(?:-\s*|de\s+)?(\d+(?:,\d+)?)\s*t(?:on)?\/h/iu, "t/h"],
  ["vazao_pre_limpeza", /Pr[eé]-?\s?limpeza\s*(?:de\s*)?(\d+(?:,\d+)?)\s*t(?:on)?\/h/iu, "t/h"],
];

const FUNDACAO = /estacas?\s+(?:do\s+tipo\s+)?h[eé]lice\s+cont[ií]nua/iu;
const TRECHO_MAX = 2000;

/** `53.275` -> 53275, `18,42` -> 18.42, `1.234,5` -> 1234.5; só valor positivo. */
export function numeroBr(texto: string): Decimal | null {
  const valor = lerDecimal(strip(texto).replaceAll(".", "").replaceAll(",", "."));
  return valor && valor.coef > 0n && !valor.negativo ? valor : null;
}

function trecho(texto: string, inicio: number, fim: number, margem = 80): string {
  let a = Math.max(0, inicio - margem);
  let b = Math.min(texto.length, fim + margem);
  if (a > 0 && /[\udc00-\udfff]/.test(texto[a] as string)) a--;
  if (b < texto.length && /[\udc00-\udfff]/.test(texto[b] as string)) b++;
  return `${a ? "…" : ""}${strip(texto.slice(a, b))}${b < texto.length ? "…" : ""}`.slice(0, TRECHO_MAX);
}

/** Capacidade, diâmetro do silo, área, vazões e fundação achados no texto, com o trecho. Pega a primeira ocorrência de cada campo. */
export function camposTecnicos(partes: readonly Parte[]): Campo[] {
  const corrido = partes.map(([, t]) => t).join(" ");
  const campos: Campo[] = [];
  const paginaDe = (achado: string): number | null => {
    const chave = [...strip(achado)].slice(0, 25).join("");
    if (!chave) return null;
    const parte = partes.find(([, t]) => t.includes(chave));
    return parte ? parte[0] : null;
  };

  for (const [campo, padrao, unidade] of PADROES_TECNICOS) {
    const m = padrao.exec(corrido);
    const valor = m ? numeroBr(m[1] as string) : null;
    if (!m || !valor) continue;
    const t = trecho(corrido, m.index, m.index + m[0].length);
    const pagina = paginaDe(m[0]);
    campos.push({ campo, valor: normalizarTexto(valor), unidade, trecho: t, pagina });
    if (campo === "capacidade_sacas") {
      const toneladas: Decimal = { negativo: false, coef: valor.coef * 60n, exp: valor.exp - 3 };
      campos.push({ campo: "capacidade", valor: normalizarTexto(toneladas), unidade: "t", trecho: `${t} (convertido: saca de 60 kg)`, pagina });
    }
  }
  const f = FUNDACAO.exec(corrido);
  if (f) {
    campos.push({ campo: "fundacao", valor: "Estaca hélice contínua", unidade: null, trecho: trecho(corrido, f.index, f.index + f[0].length), pagina: paginaDe(f[0]) });
  }
  return campos;
}
