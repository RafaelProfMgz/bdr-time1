"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiErro, consultarAcervo } from "@/lib/api";
import {
  respostaPertenceAConsultaAtual,
  type IdentidadeConsulta,
} from "@/lib/estado-consulta";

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
  autor: string | null;
  n_itens: number;
  itens_sem_custo: number;
  cliente?: string | null;
};

/** Resposta de GET /referencias: obra com campos de projeto revisados; nulo = não identificado. */
export type ObraDeReferenciaDoAcervo = ObraDoAcervo & {
  comprimento: string | null;
  largura: string | null;
  altura: string | null;
  capacidade: string | null;
  fundacao: string | null;
  arquivo: string | null;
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

export type ConsultaAcervo<T> =
  | { chave: string; dados: T; recarregar: () => void }
  | { chave: string; erro: string; ausente: boolean; recarregar: () => void };

type ResultadoConsulta<T> =
  | { dados: T }
  | { erro: string; ausente: boolean };

type EstadoConsulta<T> = {
  identidade: IdentidadeConsulta;
  resultado: ResultadoConsulta<T>;
};

export function useConsultaAcervo<T>(
  empresa: string | undefined,
  caminho: string,
): ConsultaAcervo<T> | null {
  const chave = `${empresa ?? ""}:${caminho}`;
  const contadorVersao = useRef(0);
  const execucaoAtual = useRef<IdentidadeConsulta>({ chave, versao: 0 });
  const [versao, setVersao] = useState(0);
  const [consulta, setConsulta] = useState<EstadoConsulta<T> | null>(null);

  const recarregar = useCallback(() => {
    const proximaVersao = contadorVersao.current + 1;
    contadorVersao.current = proximaVersao;
    execucaoAtual.current = { chave, versao: proximaVersao };
    setConsulta(null);
    setVersao(proximaVersao);
  }, [chave]);

  useEffect(() => {
    const identidade = { chave, versao };
    execucaoAtual.current = identidade;
    if (!empresa) return;

    const abortar = new AbortController();
    consultarAcervo<T>(empresa, caminho, abortar.signal)
      .then((dados) => {
        if (
          abortar.signal.aborted
          || !respostaPertenceAConsultaAtual(identidade, execucaoAtual.current)
        ) return;
        setConsulta({ identidade, resultado: { dados } });
      })
      .catch((causa: unknown) => {
        if (
          abortar.signal.aborted
          || !respostaPertenceAConsultaAtual(identidade, execucaoAtual.current)
        ) return;
        setConsulta({
          identidade,
          resultado: {
            erro: causa instanceof Error ? causa.message : "Não foi possível consultar os dados.",
            ausente: causa instanceof ApiErro && causa.status === 404,
          },
        });
      });

    return () => abortar.abort();
  }, [chave, empresa, caminho, versao]);

  const identidadeRenderizada = { chave, versao };
  if (
    !consulta
    || !respostaPertenceAConsultaAtual(consulta.identidade, identidadeRenderizada)
  ) return null;

  if ("dados" in consulta.resultado) {
    return { chave, dados: consulta.resultado.dados, recarregar };
  }
  return {
    chave,
    erro: consulta.resultado.erro,
    ausente: consulta.resultado.ausente,
    recarregar,
  };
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
