"use client";

import { useSyncExternalStore } from "react";
import { encerrarSessao } from "@/lib/api";
import type { Sessao } from "@/lib/tipos";

let sessaoAtual: Sessao | null = null;
let limpouSessaoAntiga = false;
const assinantes = new Set<() => void>();

function assinar(callback: () => void) {
  if (!limpouSessaoAntiga) {
    limpouSessaoAntiga = true;
    try {
      sessionStorage.removeItem("traco:id-token");
      sessionStorage.removeItem("traco:cadastro-pendente");
      localStorage.removeItem("traco:sessao");
    } catch {
      // O navegador pode bloquear o acesso ao armazenamento.
    }
  }
  assinantes.add(callback);
  return () => { assinantes.delete(callback); };
}

function lerSessao() {
  return sessaoAtual;
}

export function useSessao(): Sessao | null | undefined {
  return useSyncExternalStore(assinar, lerSessao, () => undefined);
}

export function empresaAtiva(sessao: Sessao | null | undefined) {
  return sessao?.empresas.find((empresa) => empresa.id === sessao.empresaId) ?? sessao?.empresas[0];
}

export function entrar(sessao: Sessao) {
  sessaoAtual = sessao;
  assinantes.forEach((callback) => callback());
}

export function sair() {
  encerrarSessao();
  sessaoAtual = null;
  assinantes.forEach((callback) => callback());
}
