"use client";

import { useSyncExternalStore } from "react";
import type { Orcamento, Sessao } from "@/lib/tipos";

// Persistência local da demonstração (sessão e orçamentos salvos) no localStorage.
// Na integração, a sessão vem do Firebase Auth e os orçamentos da API (M14).

const CHAVE_SESSAO = "traco:sessao";
const CHAVE_ORCAMENTOS = "traco:orcamentos";
const EVENTO = "traco:armazenamento";

function assinar(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENTO, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENTO, callback);
  };
}

function gravar(chave: string, valor: unknown) {
  if (valor === null) localStorage.removeItem(chave);
  else localStorage.setItem(chave, JSON.stringify(valor));
  window.dispatchEvent(new Event(EVENTO));
}

// useSyncExternalStore exige o mesmo objeto enquanto o texto salvo não muda.
const cache = new Map<string, { bruto: string | null; valor: unknown }>();

function ler<T>(chave: string, padrao: T): T {
  const bruto = localStorage.getItem(chave);
  const anterior = cache.get(chave);
  if (anterior && anterior.bruto === bruto) return anterior.valor as T;
  let valor: T = padrao;
  if (bruto) {
    try {
      valor = JSON.parse(bruto) as T;
    } catch {
      valor = padrao;
    }
  }
  cache.set(chave, { bruto, valor });
  return valor;
}

const SEM_ORCAMENTOS: Orcamento[] = [];

/** undefined = ainda no servidor/hidratando; null = sem sessão. */
export function useSessao(): Sessao | null | undefined {
  return useSyncExternalStore<Sessao | null | undefined>(
    assinar,
    () => ler<Sessao | null>(CHAVE_SESSAO, null),
    () => undefined,
  );
}

export function entrar(sessao: Sessao) {
  gravar(CHAVE_SESSAO, sessao);
}

export function sair() {
  gravar(CHAVE_SESSAO, null);
}

/** undefined = ainda hidratando. */
export function useOrcamentos(): Orcamento[] | undefined {
  return useSyncExternalStore<Orcamento[] | undefined>(
    assinar,
    () => ler<Orcamento[]>(CHAVE_ORCAMENTOS, SEM_ORCAMENTOS),
    () => undefined,
  );
}

export function salvarOrcamentoLocal(orcamento: Orcamento) {
  const atuais = ler<Orcamento[]>(CHAVE_ORCAMENTOS, SEM_ORCAMENTOS);
  gravar(CHAVE_ORCAMENTOS, [orcamento, ...atuais.filter((o) => o.id !== orcamento.id)]);
}
