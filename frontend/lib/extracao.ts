import type { ChavesPedido, Fundacao, Tipologia } from "@/lib/tipos";

// Conversão do pedido em chaves de busca (M7) por regras e sinônimos, sem LLM.
// Chave não encontrada fica null ("não identificado"); nenhum valor é presumido.

export type Extracao = {
  chaves: ChavesPedido;
  /** Trecho do pedido de onde cada chave saiu. */
  trechos: Partial<Record<keyof ChavesPedido, string>>;
};

export const ROTULOS: Record<keyof ChavesPedido, string> = {
  tipologia: "Tipologia",
  area: "Área construída",
  comprimento: "Comprimento",
  largura: "Largura",
  altura: "Altura",
  capacidade: "Capacidade",
  cidade: "Cidade",
  uf: "UF",
  fundacao: "Tipo de fundação",
};

export const UNIDADES: Partial<Record<keyof ChavesPedido, string>> = {
  area: "m²",
  comprimento: "m",
  largura: "m",
  altura: "m",
  capacidade: "t",
};

const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR",
  "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

const ESTADOS: [RegExp, string][] = [
  [/mato grosso do sul/i, "MS"],
  [/mato grosso/i, "MT"],
  [/goi[aá]s/i, "GO"],
  [/paran[aá]/i, "PR"],
  [/bahia/i, "BA"],
  [/tocantins/i, "TO"],
  [/rio grande do sul/i, "RS"],
  [/minas gerais/i, "MG"],
  [/s[aã]o paulo/i, "SP"],
  [/santa catarina/i, "SC"],
];

/** Converte número escrito em pt-BR ("12.000", "1.234,5", "30,5") para number. */
export function lerNumero(texto: string): number | null {
  const t = texto.trim();
  let normal: string;
  if (t.includes(",")) normal = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) normal = t.replace(/\./g, "");
  else normal = t;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

const NUM = String.raw`\d[\d.]*(?:,\d+)?`;

export function extrairChaves(pedido: string): Extracao {
  const chaves: ChavesPedido = {
    tipologia: null,
    area: null,
    comprimento: null,
    largura: null,
    altura: null,
    capacidade: null,
    cidade: null,
    uf: null,
    fundacao: null,
  };
  const trechos: Extracao["trechos"] = {};

  // Tipologia: vale a primeira que aparece no texto.
  const tipologias: [RegExp, Tipologia][] = [
    [/armaz[ée]m(?:\s+graneleiro)?|graneleiro/i, "Armazém graneleiro"],
    [/silos?(?:\s+met[aá]lico)?/i, "Silo metálico"],
    [/barrac[ãa]o(?:\s+industrial)?|galp[ãa]o\s+industrial/i, "Barracão industrial"],
    [/galp[ãa]o\s+de\s+classifica[çc][ãa]o/i, "Galpão de classificação"],
    [/casa\s+de\s+m[áa]quinas/i, "Casa de máquinas"],
    [/unidade\s+de\s+beneficiamento|beneficiamento\s+de\s+gr[ãa]os|\bUBG\b/i, "Unidade de beneficiamento de grãos"],
  ];
  let primeiro = Infinity;
  for (const [re, tipo] of tipologias) {
    const m = re.exec(pedido);
    if (m && m.index < primeiro) {
      primeiro = m.index;
      chaves.tipologia = tipo;
      trechos.tipologia = m[0];
    }
  }

  const area = new RegExp(String.raw`(${NUM})\s*(?:m²|m2|metros quadrados)`, "i").exec(pedido);
  if (area) {
    chaves.area = lerNumero(area[1]);
    trechos.area = area[0];
  }

  const cap = new RegExp(String.raw`(${NUM})\s*(mil\s+)?(?:toneladas|ton\b|t\b)`, "i").exec(pedido);
  if (cap) {
    const v = lerNumero(cap[1]);
    chaves.capacidade = v === null ? null : cap[2] ? v * 1000 : v;
    trechos.capacidade = cap[0];
  }

  const dim = new RegExp(
    String.raw`(${NUM})\s*m?\s*[x×]\s*(${NUM})\s*m?(?:\s*[x×]\s*(${NUM})\s*m?)?`,
    "i",
  ).exec(pedido);
  if (dim) {
    chaves.comprimento = lerNumero(dim[1]);
    chaves.largura = lerNumero(dim[2]);
    trechos.comprimento = dim[0];
    trechos.largura = dim[0];
    if (dim[3]) {
      chaves.altura = lerNumero(dim[3]);
      trechos.altura = dim[0];
    }
  }

  const alt = new RegExp(String.raw`(?:altura|p[ée][\s-]direito)\D{0,20}?(${NUM})\s*m\b`, "i").exec(pedido);
  if (alt) {
    chaves.altura = lerNumero(alt[1]);
    trechos.altura = alt[0];
  }

  // Cidade/UF ("Sorriso/MT", "Sorriso - MT") ou só a UF / o nome do estado.
  const cidadeUf = new RegExp(
    String.raw`([A-ZÀ-Ú][a-zà-ú]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][a-zà-ú]+)*)\s*[/–-]\s*(${UFS.join("|")})\b`,
  ).exec(pedido);
  if (cidadeUf) {
    chaves.cidade = cidadeUf[1];
    chaves.uf = cidadeUf[2];
    trechos.cidade = cidadeUf[0];
    trechos.uf = cidadeUf[0];
  } else {
    const uf = new RegExp(String.raw`\b(${UFS.join("|")})\b`).exec(pedido);
    if (uf) {
      chaves.uf = uf[1];
      trechos.uf = uf[0];
    } else {
      for (const [re, sigla] of ESTADOS) {
        const m = re.exec(pedido);
        if (m) {
          chaves.uf = sigla;
          trechos.uf = m[0];
          break;
        }
      }
    }
  }

  const fundacoes: [RegExp, Fundacao][] = [
    [/h[ée]lice(?:\s+cont[ií]nua)?/i, "Estaca hélice contínua"],
    [/pr[ée][\s-]?moldada/i, "Estaca pré-moldada"],
    [/sapatas?/i, "Sapata isolada"],
  ];
  for (const [re, tipo] of fundacoes) {
    const m = re.exec(pedido);
    if (m) {
      chaves.fundacao = tipo;
      trechos.fundacao = m[0];
      break;
    }
  }

  return { chaves, trechos };
}

export function lacunasDoPedido(chaves: ChavesPedido): string[] {
  return (Object.keys(ROTULOS) as (keyof ChavesPedido)[])
    .filter((k) => chaves[k] === null)
    .map((k) => ROTULOS[k]);
}

/** MD padronizado com as chaves encontradas e as ausentes (saída da etapa M7). */
export function gerarMarkdown({ chaves, trechos }: Extracao): string {
  const linhas = ["# Pedido convertido", "", "| Chave | Valor | Trecho do pedido |", "|---|---|---|"];
  for (const k of Object.keys(ROTULOS) as (keyof ChavesPedido)[]) {
    const v = chaves[k];
    const valor =
      v === null ? "não identificado" : `${typeof v === "number" ? v.toLocaleString("pt-BR") : v}${UNIDADES[k] ? ` ${UNIDADES[k]}` : ""}`;
    const trecho = trechos[k] ? `"${trechos[k]}"` : "—";
    linhas.push(`| ${ROTULOS[k]} | ${valor} | ${trecho} |`);
  }
  return linhas.join("\n");
}
