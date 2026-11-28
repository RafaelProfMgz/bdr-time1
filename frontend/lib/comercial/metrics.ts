import raw from "../../data/comercial/propostas.json";

export type Proposta = {
  ano: number;
  cliente: string;
  estado: string | null;
  status: string;
  categoria: string | null;
  segmento: string | null;
  tipo: string | null;
  orcamentista: string;
  solicitacao: string | null;
  entrega: string | null;
  area: number | null;
  concreto: number | null;
  aco: number | null;
};

type Row = [number, string, string | null, string, string | null, string | null, string | null, string, string | null, string | null, number | null, number | null, number | null];

export const propostas: Proposta[] = (raw as unknown as Row[]).map((r) => ({
  ano: r[0], cliente: r[1], estado: r[2], status: r[3], categoria: r[4], segmento: r[5], tipo: r[6],
  orcamentista: r[7], solicitacao: r[8], entrega: r[9], area: r[10], concreto: r[11], aco: r[12],
}));

export const GANHAS = ["Aceito", "Concluído"];
export const PERDIDAS = ["Cancelado", "Descartado"];
export const ABERTAS = ["Em andamento", "Em revisão", "On Hold"];

/** Soma apenas medições existentes; ausência de dados não significa volume zero. */
export function volumeInformado(list: Proposta[], campo: "area" | "concreto" | "aco") {
  const valores = list.map((p) => p[campo]).filter((v): v is number => v !== null && Number.isFinite(v));
  return { total: valores.length ? valores.reduce((a, b) => a + b, 0) : null, informadas: valores.length };
}

/** Taxa de conversão = ganhas / (ganhas + perdidas); propostas em aberto ficam fora. */
export function taxaConversao(list: Pick<Proposta, "status">[]): number {
  const g = list.filter((p) => GANHAS.includes(p.status)).length;
  const l = list.filter((p) => PERDIDAS.includes(p.status)).length;
  return g + l === 0 ? 0 : g / (g + l);
}

/** Dias médios entre solicitação e entrega da proposta (ignora datas faltantes ou negativas). */
export function prazoMedioDias(list: Pick<Proposta, "solicitacao" | "entrega">[]): number {
  const dias = list
    .filter((p) => p.solicitacao && p.entrega)
    .map((p) => (Date.parse(p.entrega!) - Date.parse(p.solicitacao!)) / 86400000)
    .filter((d) => d >= 0 && d < 365);
  return dias.length ? dias.reduce((a, b) => a + b, 0) / dias.length : 0;
}

export function contarPor<T>(list: T[], key: (p: T) => string | null, top = 10) {
  const m = new Map<string, number>();
  for (const p of list) {
    const k = key(p) ?? "Não informado";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].map(([nome, total]) => ({ nome, total })).sort((a, b) => b.total - a.total).slice(0, top);
}

export function conversaoPor(list: Proposta[], key: (p: Proposta) => string | null, top = 8) {
  const m = new Map<string, Proposta[]>();
  for (const p of list) {
    const k = key(p) ?? "Não informado";
    m.set(k, [...(m.get(k) ?? []), p]);
  }
  return [...m.entries()]
    .map(([nome, ps]) => ({ nome, total: ps.length, ganhas: ps.filter((p) => GANHAS.includes(p.status)).length, taxa: taxaConversao(ps) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, top);
}
