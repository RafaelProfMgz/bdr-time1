import { aparar } from "./assistente";
import {
  UM, ZERO, comparar, dividir, enxuto, fixo, inteiro, lerRacional, multiplicar, somar, subtrair, type Racional,
} from "./decimal";
import { ErroFerramenta } from "./ferramentas";

export const CASAS_QUANTIDADE = 4;
export const CASAS_DINHEIRO = 2;
export const CASAS_CONVERSAO = 8;
export const MAX_PECAS = 100_000;

const FORMATO = /^[+-]?\d{1,15}(?:\.\d{1,6})?$/;
const CEM = inteiro(100);

/** Lê um valor decimal da IA: texto como `12.5` (ou número, que o modelo às vezes manda), sem expoente nem vírgula. */
function lerValor(entrada: Record<string, unknown>, campo: string, regra: "positivo" | "nao_negativo" = "positivo") {
  const bruto = entrada[campo];
  if (bruto === undefined || bruto === null || bruto === "") throw new ErroFerramenta(`informe ${campo}`);
  const texto = typeof bruto === "string" ? aparar(bruto) : typeof bruto === "number" && Number.isFinite(bruto) ? String(bruto) : "";
  const valor = FORMATO.test(texto) ? lerRacional(texto) : null;
  if (!valor) throw new ErroFerramenta(`${campo} deve ser um decimal em texto, com ponto, ex.: "12.5"`);
  const sinal = comparar(valor, ZERO);
  if (regra === "positivo" ? sinal <= 0 : sinal < 0) {
    throw new ErroFerramenta(`${campo} deve ser ${regra === "positivo" ? "maior que zero" : "zero ou mais"}`);
  }
  return { valor, texto: enxuto(valor, 6).texto };
}

function lerPecas(entrada: Record<string, unknown>): number | null {
  const bruto = entrada.pecas;
  if (bruto === undefined || bruto === null || bruto === "") return null;
  const texto = typeof bruto === "number" ? String(bruto) : typeof bruto === "string" ? aparar(bruto) : "";
  const pecas = /^\d{1,6}$/.test(texto) ? Number(texto) : 0;
  if (pecas < 1 || pecas > MAX_PECAS) throw new ErroFerramenta(`pecas deve ser um inteiro de 1 a ${MAX_PECAS}`);
  return pecas;
}

export const normalizar = (texto: string) =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9²³]+/g, " ").trim();

type TipoQuantitativo = "area" | "volume" | "perimetro" | "forma" | "aco";

interface Regra {
  campos: string[];
  unidade: string;
  formula: string;
  conta: (v: Racional[]) => Racional;
  texto: (t: string[]) => string;
}

const REGRAS: Record<TipoQuantitativo, Regra> = {
  area: {
    campos: ["comprimento", "largura"], unidade: "m²", formula: "comprimento × largura",
    conta: ([c, l]) => multiplicar(c, l), texto: ([c, l]) => `${c} × ${l}`,
  },
  volume: {
    campos: ["comprimento", "largura", "altura"], unidade: "m³", formula: "comprimento × largura × altura",
    conta: ([c, l, a]) => multiplicar(multiplicar(c, l), a), texto: ([c, l, a]) => `${c} × ${l} × ${a}`,
  },
  perimetro: {
    campos: ["comprimento", "largura"], unidade: "m", formula: "2 × (comprimento + largura)",
    conta: ([c, l]) => multiplicar(inteiro(2), somar(c, l)), texto: ([c, l]) => `2 × (${c} + ${l})`,
  },
  forma: {
    campos: ["comprimento", "largura", "altura"], unidade: "m²",
    formula: "2 × (comprimento + largura) × altura (faces laterais de peça retangular)",
    conta: ([c, l, a]) => multiplicar(multiplicar(inteiro(2), somar(c, l)), a), texto: ([c, l, a]) => `2 × (${c} + ${l}) × ${a}`,
  },
  aco: {
    campos: ["volume", "taxa"], unidade: "kg", formula: "volume de concreto (m³) × taxa de aço (kg/m³)",
    conta: ([v, t]) => multiplicar(v, t), texto: ([v, t]) => `${v} × ${t}`,
  },
};

const TIPOS: Record<string, TipoQuantitativo> = {
  area: "area", volume: "volume", perimetro: "perimetro", forma: "forma", aco: "aco", "aco por taxa": "aco",
};

/** Quantitativo de uma peça ou de `pecas` peças iguais, com a fórmula e a conta feita. */
export function calcularQuantitativo(entrada: Record<string, unknown>) {
  const tipo = TIPOS[normalizar(typeof entrada.tipo === "string" ? entrada.tipo : "")];
  if (!tipo) throw new ErroFerramenta("tipo deve ser area, volume, perimetro, forma ou aco");
  const regra = REGRAS[tipo];
  const lidos = regra.campos.map((campo) => lerValor(entrada, campo));
  const pecas = lerPecas(entrada);
  let quantidade = regra.conta(lidos.map(({ valor }) => valor));
  let conta = regra.texto(lidos.map(({ texto }) => texto));
  let formula = regra.formula;
  if (pecas !== null) {
    quantidade = multiplicar(quantidade, inteiro(pecas));
    conta = `(${conta}) × ${pecas}`;
    formula = `(${formula}) × peças`;
  }
  const { texto } = fixo(quantidade, CASAS_QUANTIDADE);
  return { tipo, quantidade: texto, unidade: regra.unidade, formula, conta: `${conta} = ${texto} ${regra.unidade}` };
}

export const PARCELAS_BDI = ["ac", "s", "r", "g", "df", "l", "i"] as const;

/**
 * BDI pela fórmula do Acórdão TCU 2622/2013: ((1 + AC + S + R + G) × (1 + DF) × (1 + L) / (1 − I)) − 1, com as
 * parcelas informadas em % e todas obrigatórias (parcela que não se aplica vem como "0"). O preço de venda usa o BDI
 * exato, não o arredondado.
 */
export function aplicarBdi(entrada: Record<string, unknown>) {
  const custo = lerValor(entrada, "custo_direto");
  const p = Object.fromEntries(PARCELAS_BDI.map((campo) => {
    const lido = lerValor(entrada, campo, "nao_negativo");
    if (comparar(lido.valor, CEM) >= 0) throw new ErroFerramenta(`${campo} deve ser menor que 100 (%)`);
    return [campo, lido];
  })) as Record<(typeof PARCELAS_BDI)[number], { valor: Racional; texto: string }>;
  const f = (campo: (typeof PARCELAS_BDI)[number]) => dividir(p[campo].valor, CEM);
  const custos = somar(UM, somar(somar(f("ac"), f("s")), somar(f("r"), f("g"))));
  const fator = dividir(multiplicar(multiplicar(custos, somar(UM, f("df"))), somar(UM, f("l"))), subtrair(UM, f("i")));
  return {
    bdi_pct: fixo(multiplicar(subtrair(fator, UM), CEM), CASAS_DINHEIRO).texto,
    custo_direto: fixo(custo.valor, CASAS_DINHEIRO).texto,
    preco_venda: fixo(multiplicar(custo.valor, fator), CASAS_DINHEIRO).texto,
    parcelas_pct: Object.fromEntries(PARCELAS_BDI.map((campo) => [campo, p[campo].texto])),
    formula: "BDI = ((1 + AC + S + R + G) × (1 + DF) × (1 + L) / (1 − I)) − 1 (Acórdão TCU 2622/2013); "
      + "preço de venda = custo direto × (1 + BDI)",
  };
}

interface Unidade {
  simbolo: string;
  grandeza: string;
  /** Quanto vale 1 desta unidade na unidade base da grandeza. */
  fator: Racional;
  nomes: string[];
}

const decimal = (texto: string) => lerRacional(texto) as Racional;

const UNIDADES: Unidade[] = [
  { simbolo: "mm", grandeza: "comprimento", fator: decimal("0.001"), nomes: ["mm", "milimetro", "milimetros"] },
  { simbolo: "cm", grandeza: "comprimento", fator: decimal("0.01"), nomes: ["cm", "centimetro", "centimetros"] },
  { simbolo: "m", grandeza: "comprimento", fator: UM, nomes: ["m", "metro", "metros"] },
  { simbolo: "km", grandeza: "comprimento", fator: inteiro(1000), nomes: ["km", "quilometro", "quilometros"] },
  { simbolo: "m²", grandeza: "área", fator: UM, nomes: ["m²", "m2", "metro quadrado", "metros quadrados"] },
  { simbolo: "ha", grandeza: "área", fator: inteiro(10_000), nomes: ["ha", "hectare", "hectares"] },
  { simbolo: "km²", grandeza: "área", fator: inteiro(1_000_000), nomes: ["km²", "km2", "quilometro quadrado", "quilometros quadrados"] },
  { simbolo: "m³", grandeza: "volume", fator: UM, nomes: ["m³", "m3", "metro cubico", "metros cubicos"] },
  { simbolo: "L", grandeza: "volume", fator: decimal("0.001"), nomes: ["l", "litro", "litros"] },
  { simbolo: "kg", grandeza: "massa", fator: UM, nomes: ["kg", "quilo", "quilos", "quilograma", "quilogramas"] },
  { simbolo: "t", grandeza: "massa", fator: inteiro(1000), nomes: ["t", "ton", "tonelada", "toneladas"] },
  {
    simbolo: "saca (60 kg)", grandeza: "massa", fator: inteiro(60),
    nomes: ["saca", "sacas", "sc", "saca 60 kg", "saca de 60 kg", "sacas de 60 kg", "saca 60kg", "saca (60 kg)"],
  },
];

const POR_NOME = new Map(UNIDADES.flatMap((u) => u.nomes.map((nome) => [normalizar(nome), u] as const)));
const SIMBOLOS = UNIDADES.map((u) => u.simbolo).join(", ");

function unidade(entrada: Record<string, unknown>, campo: "de" | "para") {
  const nome = typeof entrada[campo] === "string" ? aparar(entrada[campo]) : "";
  if (!nome) throw new ErroFerramenta(`informe ${campo}`);
  const achada = POR_NOME.get(normalizar(nome));
  if (!achada) throw new ErroFerramenta(`unidade sem regra de conversão: ${nome.slice(0, 30)}; use ${SIMBOLOS}`);
  return achada;
}

/** Conversão só entre unidades da mesma grandeza, com fator fixo. Massa e volume nunca se convertem (dependem de densidade). */
export function converterUnidade(entrada: Record<string, unknown>) {
  const de = unidade(entrada, "de");
  const para = unidade(entrada, "para");
  if (de.grandeza !== para.grandeza) {
    throw new ErroFerramenta(`sem regra para converter ${de.simbolo} (${de.grandeza}) em ${para.simbolo} (${para.grandeza})`);
  }
  const { valor, texto } = lerValor(entrada, "valor", "nao_negativo");
  const razao = dividir(de.fator, para.fator);
  const resultado = enxuto(multiplicar(valor, razao), CASAS_CONVERSAO);
  const [maior, menor, fator] = comparar(razao, UM) >= 0 ? [de, para, razao] : [para, de, dividir(UM, razao)];
  return {
    valor: texto,
    de: de.simbolo,
    para: para.simbolo,
    resultado: resultado.texto,
    regra: `1 ${maior.simbolo} = ${enxuto(fator, CASAS_CONVERSAO).texto} ${menor.simbolo}`,
    arredondado: !resultado.exato,
  };
}
