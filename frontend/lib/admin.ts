"use client";

import { useEffect, useState } from "react";
import { ApiErro, consultarPlataforma } from "@/lib/api";

/** Contrato de GET /admin/custos, /admin/uso e /admin/saude (docs/api/openapi.json, tag Administração). */
export type CustosDaPlataforma = {
  disponivel: boolean;
  motivo: string | null;
  atualizado_em: string;
  proxima_atualizacao: string;
  moeda: string;
  aviso: string;
  servicos_filtrados: string[];
  mes: {
    inicio: string;
    ate: string;
    total: string | null;
    previsao_fim_do_mes: string | null;
    orcamento: string | null;
    percentual_orcamento: string | null;
    percentual_previsao: string | null;
  };
  por_servico: { servico: string; total: string }[];
  diario: { data: string; total: string; estimado: boolean }[];
};

export type MetricaDeUso = {
  chave: string;
  nome: string;
  unidade: string;
  janela_horas: number;
  resumo_tipo: "soma" | "ultimo";
  resumo: string | null;
  serie: { instante: string; valor: string }[];
};

export type UsoDaPlataforma = {
  disponivel: boolean;
  motivo: string | null;
  atualizado_em: string;
  metricas: MetricaDeUso[];
};

export type ComponenteDeSaude = {
  chave: string;
  nome: string;
  status: "ok" | "falha" | "nao_configurado";
  latencia_ms: number | null;
  detalhe: string | null;
};

export type SaudeDaPlataforma = {
  verificado_em: string;
  componentes: ComponenteDeSaude[];
  fila: { pendentes: number | null; em_processamento: number | null; atrasadas: number | null; falhas_dlq: number | null } | null;
};

export const SEM_ACESSO = "A central administrativa é restrita à equipe da plataforma.";

export type Leitura<T> = { dados: T | null; erro: string | null; semAcesso: boolean; lidoEm: number | null };

/**
 * Lê um endpoint da central e repete a cada `intervaloMs` enquanto a aba está visível.
 * Mantém o último dado bom quando uma leitura falha.
 */
export function useLeituraPeriodica<T>(caminho: string, intervaloMs: number): Leitura<T> & { recarregar: () => void } {
  const [estado, setEstado] = useState<Leitura<T>>({ dados: null, erro: null, semAcesso: false, lidoEm: null });
  const [rodada, setRodada] = useState(0);

  useEffect(() => {
    const abortar = new AbortController();
    let relogio: ReturnType<typeof setTimeout> | undefined;
    const ler = () => {
      if (document.visibilityState === "hidden") {
        relogio = setTimeout(ler, intervaloMs);
        return;
      }
      consultarPlataforma<T>(caminho, abortar.signal)
        .then((dados) => {
          if (!abortar.signal.aborted) setEstado({ dados, erro: null, semAcesso: false, lidoEm: Date.now() });
        })
        .catch((e: unknown) => {
          if (abortar.signal.aborted) return;
          const semAcesso = e instanceof ApiErro && e.status === 403;
          setEstado((anterior) => ({
            ...anterior,
            semAcesso,
            erro: semAcesso ? SEM_ACESSO : e instanceof Error ? e.message : "Não foi possível ler a central.",
          }));
        })
        .finally(() => {
          if (!abortar.signal.aborted) relogio = setTimeout(ler, intervaloMs);
        });
    };
    ler();
    return () => {
      abortar.abort();
      clearTimeout(relogio);
    };
  }, [caminho, intervaloMs, rodada]);

  return { ...estado, recarregar: () => setRodada((r) => r + 1) };
}

let acessoConhecido: { uid: string; admin: boolean } | null = null;

/** Se o usuário pode abrir a central. Pergunta uma vez por sessão; falha = sem acesso (o item some). */
export function useAcessoAdmin(uid: string | null | undefined) {
  const [resposta, setResposta] = useState(acessoConhecido);

  useEffect(() => {
    if (!uid || acessoConhecido?.uid === uid) return;
    const abortar = new AbortController();
    consultarPlataforma<SaudeDaPlataforma>("/admin/saude", abortar.signal)
      .then(() => true)
      .catch(() => false)
      .then((admin) => {
        if (abortar.signal.aborted) return;
        acessoConhecido = { uid, admin };
        setResposta(acessoConhecido);
      });
    return () => abortar.abort();
  }, [uid]);

  const atual = resposta?.uid === uid ? resposta : acessoConhecido?.uid === uid ? acessoConhecido : null;
  return Boolean(uid && atual?.admin);
}

const usd = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Valor em dólar com duas casas; o texto da API já vem com a escala certa. */
export function formatarUsd(valor: string | number) {
  return usd.format(Number(valor));
}
