// Formatação no padrão brasileiro com casas decimais fixas por grandeza (DESIGN.md seção 3).

const CASAS_POR_UNIDADE: Record<string, number> = {
  "m³": 2,
  "m²": 2,
  m: 2,
  kg: 2,
  t: 2,
  un: 0,
};

export function casasDaUnidade(unidade: string): number {
  return CASAS_POR_UNIDADE[unidade] ?? 2;
}

/** Taxa por m² construído: uma casa a mais que a quantidade, e no mínimo 2 para unidades inteiras. */
export function casasDaTaxa(unidade: string): number {
  const casas = casasDaUnidade(unidade);
  return casas === 0 ? 2 : casas + 1;
}

const cacheFormatadores = new Map<number, Intl.NumberFormat>();

export function formatarNumero(valor: number, casas = 2): string {
  let f = cacheFormatadores.get(casas);
  if (!f) {
    f = new Intl.NumberFormat("pt-BR", {
      minimumFractionDigits: casas,
      maximumFractionDigits: casas,
    });
    cacheFormatadores.set(casas, f);
  }
  return f.format(valor);
}

const formatadoresLivres = new Map<number, Intl.NumberFormat>();

/** Número sem casas fixas (até `maxCasas`), para valores de planilha de grandeza desconhecida. */
export function formatarNumeroLivre(valor: number, maxCasas = 6): string {
  let f = formatadoresLivres.get(maxCasas);
  if (!f) {
    f = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: maxCasas });
    formatadoresLivres.set(maxCasas, f);
  }
  return f.format(valor);
}

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarMoeda(valor: number): string {
  return moeda.format(valor);
}

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const soData = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

/** Data com ano de 4 dígitos; texto só com data (AAAA-MM-DD) não ganha hora nem desloca o dia. */
export function formatarData(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return soData.format(new Date(iso));
  return dataHora.format(new Date(iso));
}

export function formatarPct(valor: number, casas = 0): string {
  return `${formatarNumero(valor, casas)}%`;
}

/**
 * Lê um número digitado no padrão brasileiro ("1.234,56") ou com ponto decimal ("1234.56").
 * Vazio ou inválido devolve null: quem chama decide se é erro ou "não identificado".
 */
export function lerNumero(texto: string): number | null {
  const limpo = texto.trim().replace(/\s/g, "");
  if (!limpo) return null;
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  if (!/^\d+(\.\d+)?$/.test(normalizado)) return null;
  return Number(normalizado);
}
