"use client";

import { useSyncExternalStore } from "react";
import { TOKEN_SESSAO } from "@/lib/api";
import type { Sessao } from "@/lib/tipos";

const CHAVE_SESSAO = "traco:sessao";
const EVENTO = "traco:armazenamento";
let brutoEmCache: string | null = null;
let sessaoEmCache: Sessao | null = null;

function assinar(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENTO, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENTO, callback);
  };
}

function lerSessao(): Sessao | null {
  if (!sessionStorage.getItem(TOKEN_SESSAO)) return null;
  const bruto = localStorage.getItem(CHAVE_SESSAO);
  if (bruto === brutoEmCache) return sessaoEmCache;
  brutoEmCache = bruto;
  sessaoEmCache = null;
  if (bruto) {
    try {
      const sessao = JSON.parse(bruto) as Sessao | null;
      if (Array.isArray(sessao?.empresas)) sessaoEmCache = sessao;
    } catch {
      // Uma sessão inválida será refeita pelo login.
    }
  }
  return sessaoEmCache;
}

export function useSessao(): Sessao | null | undefined {
  return useSyncExternalStore(assinar, lerSessao, () => undefined);
}

export function empresaAtiva(sessao: Sessao | null | undefined) {
  return sessao?.empresas.find((empresa) => empresa.id === sessao.empresaId) ?? sessao?.empresas[0];
}

export function entrar(sessao: Sessao) {
  localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao));
  window.dispatchEvent(new Event(EVENTO));
}

export function sair() {
  sessionStorage.removeItem(TOKEN_SESSAO);
  localStorage.removeItem(CHAVE_SESSAO);
  window.dispatchEvent(new Event(EVENTO));
}
