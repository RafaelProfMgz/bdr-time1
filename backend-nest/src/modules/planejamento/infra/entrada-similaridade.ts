import {
  CAMPOS_NUMERICOS, RankingNaoFinito, type AtributosRanking, type CandidatoRanking,
} from "../domain/planejamento";

/** Limites do contrato `v1` do serviço de similaridade. O legado aceita valores fora deles. */
export const LIMITE_MEDIDA = 1e15;
export const LIMITE_TEXTO = 255;

type Texto = "tipologia" | "fundacao";

// Mesmas palavras ignoradas do `semelhanca.py` do legado.
const IGNORADAS = new Set(["de", "da", "do", "das", "dos", "e", "com", "para", "em", "a", "o"]);
const GENERICAS_FUNDACAO = new Set(["estaca", "estacas", "fundacao", "tipo"]);
const SEM_PALAVRAS = "-".repeat(LIMITE_TEXTO - 55);

/** Palavras comparadas pelo legado (`_palavras` e, na fundação, sem as genéricas), na ordem em que aparecem. */
function palavras(texto: string, campo: Texto) {
  const achadas = texto.normalize("NFKD").replace(/[^\x00-\x7f]/g, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const ignoradas = (palavra: string) => IGNORADAS.has(palavra) || (campo === "fundacao" && GENERICAS_FUNDACAO.has(palavra));
  return [...new Set(achadas.filter((palavra) => !ignoradas(palavra)))];
}

/**
 * Medida acima do limite do contrato: divide todas as medidas do campo (pedido e candidatos) por uma potência de 2.
 * A divisão é exata, e a padronização e a diferença percentual não mudam com a escala, então o resultado é o do legado.
 */
function reduzirMedidas(chaves: AtributosRanking, candidatos: CandidatoRanking[]) {
  const reduzidas = { chaves: { ...chaves }, candidatos: candidatos.map((c) => ({ ...c })) };
  for (const campo of CAMPOS_NUMERICOS) {
    const valores = [chaves[campo], ...candidatos.map((c) => c[campo])].filter((v): v is number => v !== null);
    if (valores.some((v) => !Number.isFinite(v))) throw new RankingNaoFinito();
    const maior = Math.max(0, ...valores.map(Math.abs));
    if (maior <= LIMITE_MEDIDA) continue;
    let fator = 1;
    while (maior * fator > LIMITE_MEDIDA) fator /= 2;
    const dividir = (v: number | null) => (v === null ? null : v * fator);
    reduzidas.chaves[campo] = dividir(chaves[campo]);
    reduzidas.candidatos.forEach((c, i) => { c[campo] = dividir(candidatos[i][campo]); });
  }
  return reduzidas;
}

/**
 * Texto acima do limite do contrato: o legado só compara o conjunto de palavras (ou o texto inteiro, se não sobra
 * palavra), então cada palavra do campo vira um código curto e igual em todos os textos do pedido.
 */
function codificarTextos(chaves: AtributosRanking, candidatos: CandidatoRanking[]) {
  for (const campo of ["tipologia", "fundacao"] as const) {
    const todos = [chaves[campo], ...candidatos.map((c) => c[campo])];
    if (!todos.some((t) => t !== null && t.length > LIMITE_TEXTO)) continue;
    const codigos = new Map<string, string>();
    const codificar = (texto: string | null) => {
      if (texto === null) return null;
      const achadas = palavras(texto, campo);
      if (!achadas.length) return texto.length > LIMITE_TEXTO ? SEM_PALAVRAS : texto;
      return achadas.map((p) => {
        if (!codigos.has(p)) codigos.set(p, `x${codigos.size.toString(36)}`);
        return codigos.get(p);
      }).join(" ");
    };
    chaves[campo] = codificar(chaves[campo]) as string;
    for (const candidato of candidatos) candidato[campo] = codificar(candidato[campo]) as string;
    if ([chaves[campo], ...candidatos.map((c) => c[campo])].some((t) => t !== null && t.length > LIMITE_TEXTO)) {
      throw new RankingNaoFinito();
    }
  }
}

/** Entrada que o serviço aceita e que dá o mesmo ranking que o legado daria com os valores originais. */
export function prepararEntrada(chaves: AtributosRanking, candidatos: CandidatoRanking[]) {
  const pronta = reduzirMedidas(chaves, candidatos);
  codificarTextos(pronta.chaves, pronta.candidatos);
  return pronta;
}

