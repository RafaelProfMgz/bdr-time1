import detalhes from "../../data/comercial/propostas-detalhes.json";
import { propostas as base, GANHAS, PERDIDAS, ABERTAS, type Proposta } from "./metrics";

export type PropostaDetalhada = Proposta & {
  id: number;
  numero: string | null;
  obra: string | null;
  municipio: string | null;
};

export type FiltroPropostas = {
  campo?: "categoria" | "segmento" | "cliente" | "orcamentista" | "tipo" | "estado";
  nome?: string;
  resultado?: "Ganhas" | "Perdidas" | "Em aberto";
};

export const propostas = base.map((p, id): PropostaDetalhada => ({
  ...p, id, numero: detalhes[id]?.[0] ?? null,
  obra: detalhes[id]?.[1] ?? null, municipio: detalhes[id]?.[2] ?? null,
}));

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
    p.estado, p.status, p.categoria, p.segmento, p.orcamentista,
  ].join(" ")).includes(termo));
}