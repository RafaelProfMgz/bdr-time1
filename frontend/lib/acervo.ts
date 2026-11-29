"use client";

import { useEffect, useState } from "react";
import { ApiErro, consultarAcervo } from "@/lib/api";

export type ObraDoAcervo = {
  id: number;
  nome: string;
  tipologia: string;
  cidade: string | null;
  uf: string | null;
  ano: number | null;
  area_m2: string | null;
  status: string;
};

export type OrigemDoAcervo = { nome_arquivo: string; revisao: string | null; aba: string; linha: number };

export type FichaDaObra = ObraDoAcervo & {
  documentos: { id: number; nome_arquivo: string; disciplina: string | null; revisao: string | null; status: string }[];
  itens: (OrigemDoAcervo & {
    id: string;
    descricao: string;
    unidade: string | null;
    quantidade: string | null;
    custo_unitario: string | null;
  })[];
  proximo_offset: number | null;
  pode_ver_precos: boolean;
};

export type OrcamentoDoAcervo = {
  id: string;
  codigo: string;
  titulo: string;
  status: string;
  criado_em: string;
  total: string | null;
};

export type OrcamentosRecentes = { orcamentos: OrcamentoDoAcervo[]; pode_ver_precos: boolean };

type ObraDeReferencia = { obra_id: number; obra_nome: string };

export type FichaDoOrcamento = OrcamentoDoAcervo & {
  pedido_texto: string | null;
  referencias: (ObraDeReferencia & { similaridade: string | null })[];
  itens: {
    id: string;
    descricao: string;
    unidade: string;
    quantidade: string;
    custo_unitario: string | null;
    origens: (OrigemDoAcervo & ObraDeReferencia & { item_planilha_id: string })[];
  }[];
  pode_ver_precos: boolean;
};

type Consulta<T> = { chave: string; dados: T } | { chave: string; erro: string; ausente: boolean };

export function useConsultaAcervo<T>(empresa: string | undefined, caminho: string) {
  const chave = `${empresa ?? ""}:${caminho}`;
  const [consulta, setConsulta] = useState<Consulta<T> | null>(null);

  useEffect(() => {
    if (!empresa) return;
    const abortar = new AbortController();
    consultarAcervo<T>(empresa, caminho, abortar.signal)
      .then((dados) => {
        if (!abortar.signal.aborted) setConsulta({ chave, dados });
      })
      .catch((causa: unknown) => {
        if (abortar.signal.aborted) return;
        setConsulta({
          chave,
          erro: causa instanceof Error ? causa.message : "Não foi possível consultar os dados.",
          ausente: causa instanceof ApiErro && causa.status === 404,
        });
      });
    return () => abortar.abort();
  }, [chave, empresa, caminho]);

  return consulta?.chave === chave ? consulta : null;
}

const STATUS: Record<string, string> = {
  planejada: "Planejada",
  em_andamento: "Em andamento",
  concluida: "Concluída",
  na_fila: "Na fila",
  processando: "Processando",
  concluido: "Concluído",
  erro: "Erro",
  superado: "Superado",
  rascunho: "Rascunho",
  validado: "Validado",
  enviado: "Enviado",
  aprovado: "Aprovado",
  recusado: "Recusado",
};

export function rotuloStatus(status: string) {
  return STATUS[status] ?? status;
}

export type Contagem = { nome: string; total: number };
export type VolumeInformado = { total: string | null; informadas: number };

/** Resposta de GET /painel: tudo calculado no banco; ausências vêm como null. */
export type PainelDoAcervo = {
  anos: number[];
  ano: number | null;
  obras: {
    total: number;
    area: VolumeInformado;
    por_tipologia: Contagem[];
    por_uf: Contagem[];
    por_status: Contagem[];
  };
  itens_revisados: number;
  orcamentos: {
    total: number;
    por_status: Contagem[];
    por_ano: { ano: number; total: number; aprovados: number; recusados: number }[];
    valor_aprovado: VolumeInformado | null;
  } | null;
};
