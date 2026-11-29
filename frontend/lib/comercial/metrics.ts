// Métricas do painel comercial. As propostas são os orçamentos da empresa ativa (GET /propostas).

export type Proposta = {
  ano: number;
  cliente: string | null;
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

// Status do orçamento no Traço: aprovado pelo cliente = ganha; recusado = perdida; o resto segue aberto.
export const GANHAS = ["aprovado"];
export const PERDIDAS = ["recusado"];
export const ABERTAS = ["rascunho", "validado", "enviado"];

export const ROTULO_STATUS: Record<string, string> = {
  rascunho: "Rascunho",
  validado: "Validado",
  enviado: "Enviado",
  aprovado: "Aprovado",
  recusado: "Recusado",
};

/** Soma apenas medições existentes; ausência de dados não significa volume zero. */
export function volumeInformado(list: Proposta[], campo: "area" | "concreto" | "aco") {
  const valores = list.map((p) => p[campo]).filter((v): v is number => v !== null && Number.isFinite(v));
  return { total: valores.length ? valores.reduce((a, b) => a + b, 0) : null, informadas: valores.length };
}

/** Taxa de conversão = ganhas / (ganhas + perdidas); propostas em aberto ficam fora.
 *  Sem proposta decidida não há taxa: devolve null (não identificado), nunca 0. */
export function taxaConversao(list: Pick<Proposta, "status">[]): number | null {
  const g = list.filter((p) => GANHAS.includes(p.status)).length;
  const l = list.filter((p) => PERDIDAS.includes(p.status)).length;
  return g + l === 0 ? null : g / (g + l);
}

/** Dias médios entre solicitação e entrega da proposta (ignora datas faltantes ou negativas). */
export function prazoMedioDias(list: Pick<Proposta, "solicitacao" | "entrega">[]): number | null {
  const dias = list
    .filter((p) => p.solicitacao && p.entrega)
    .map((p) => (Date.parse(p.entrega!) - Date.parse(p.solicitacao!)) / 86400000)
    .filter((d) => d >= 0 && d < 365);
  return dias.length ? dias.reduce((a, b) => a + b, 0) / dias.length : null;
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

/** Clientes identificados; null e campos em branco não são um cliente. */
export function contarClientes(list: Pick<Proposta, "cliente">[]): number {
  return new Set(list.map((p) => p.cliente?.trim()).filter(Boolean)).size;
}
