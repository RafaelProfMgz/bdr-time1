import { GANHAS, PERDIDAS, ABERTAS, ROTULO_STATUS, type Proposta } from "./metrics";

export type PropostaDetalhada = Proposta & {
  id: string;
  numero: string | null;
  obra: string | null;
  municipio: string | null;
};

export type FiltroPropostas = {
  campo?: "categoria" | "segmento" | "cliente" | "orcamentista" | "tipo" | "estado";
  nome?: string;
  resultado?: "Ganhas" | "Perdidas" | "Em aberto";
};

/** Resposta de GET /propostas. Ausências vêm como null; números decimais vêm como texto. */
export type PropostaDaApi = {
  id: string;
  ano: number;
  numero: string;
  cliente: string | null;
  obra: string | null;
  municipio: string | null;
  estado: string | null;
  status: string;
  categoria: string | null;
  orcamentista: string | null;
  solicitacao: string;
  entrega: string | null;
  area: string | number | null;
  concreto: string | number | null;
  aco: string | number | null;
};

const numero = (v: string | number | null) => (v === null ? null : Number(v));

export function daApi(p: PropostaDaApi): PropostaDetalhada {
  return {
    id: p.id, ano: p.ano, numero: p.numero, obra: p.obra, municipio: p.municipio,
    cliente: p.cliente ?? "Não informado", estado: p.estado, status: p.status,
    categoria: p.categoria, segmento: null, tipo: null,
    orcamentista: p.orcamentista ?? "Não informado",
    solicitacao: p.solicitacao, entrega: p.entrega,
    area: numero(p.area), concreto: numero(p.concreto), aco: numero(p.aco),
  };
}

export function filtrarPropostas(lista: PropostaDetalhada[], filtro: FiltroPropostas) {
  const statuses = filtro.resultado === "Ganhas" ? GANHAS
    : filtro.resultado === "Perdidas" ? PERDIDAS
    : filtro.resultado === "Em aberto" ? ABERTAS : null;
  return lista.filter((p) =>
    (!filtro.campo || (p[filtro.campo] ?? "Não informado") === filtro.nome)
    && (!statuses || statuses.includes(p.status)),
  );
}

export function buscarPropostas(lista: PropostaDetalhada[], busca: string) {
  const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  const termo = normalizar(busca.trim());
  return lista.filter((p) => normalizar([
    `${p.ano}_${p.numero ?? ""}`, p.cliente, p.obra, p.municipio,
    p.estado, ROTULO_STATUS[p.status] ?? p.status, p.categoria, p.segmento, p.orcamentista,
  ].join(" ")).includes(termo));
}