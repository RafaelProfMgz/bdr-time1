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
// Bordas que o `str.strip()` do Python remove (o `trim` do JS difere em \uFEFF e \x1c-\x1f).
const BORDAS = /^[\t-\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\t-\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g;

/** Chave de igualdade do legado para texto sem palavras: `strip().casefold()`. */
const chaveSemPalavras = (texto: string) => texto.replace(BORDAS, "").toUpperCase().toLowerCase();

/** Código curto só de `-` e `_` (sem palavra), único por número; pula as chaves que já existem como texto curto no pedido. */
function codigoSemPalavras(reservadas: Set<string>, usadas: number) {
  for (let n = usadas + 1; ; n++) {
    const codigo = [...n.toString(2)].map((bit) => (bit === "1" ? "-" : "_")).join("");
    if (!reservadas.has(codigo)) return { codigo, proximo: n };
  }
}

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
 * Texto acima do limite do contrato: o legado só compara o conjunto de palavras, então cada palavra do campo vira um
 * código curto e igual em todos os textos do pedido. Sem palavra, o legado compara `strip().casefold()` do texto
 * inteiro: o texto aparado segue se couber, senão recebe um código por chave, distinto de qualquer outra chave.
 */
function codificarTextos(chaves: AtributosRanking, candidatos: CandidatoRanking[]) {
  for (const campo of ["tipologia", "fundacao"] as const) {
    const todos = [chaves[campo], ...candidatos.map((c) => c[campo])];
    if (!todos.some((t) => t !== null && t.length > LIMITE_TEXTO)) continue;
    const codigos = new Map<string, string>();
    const semPalavras = new Map<string, string>();
    const reservadas = new Set(todos.flatMap((t) => {
      if (t === null || palavras(t, campo).length) return [];
      const aparada = t.replace(BORDAS, "");
      return aparada.length > LIMITE_TEXTO ? [] : [chaveSemPalavras(t)];
    }));
    let usadas = 0;
    const codificar = (texto: string | null) => {
      if (texto === null) return null;
      const achadas = palavras(texto, campo);
      if (!achadas.length) {
        const aparada = texto.replace(BORDAS, "");
        if (aparada.length <= LIMITE_TEXTO) return texto.length > LIMITE_TEXTO ? aparada : texto;
        const chave = chaveSemPalavras(texto);
        if (!semPalavras.has(chave)) {
          const { codigo, proximo } = codigoSemPalavras(reservadas, usadas);
          usadas = proximo;
          semPalavras.set(chave, codigo);
        }
        return semPalavras.get(chave) as string;
      }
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

