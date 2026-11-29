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

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarMoeda(valor: number): string {
  return moeda.format(valor);
}

const data = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function formatarData(iso: string): string {
  return data.format(new Date(iso));
}

export function formatarPct(valor: number): string {
  return `${formatarNumero(valor, 0)}%`;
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
