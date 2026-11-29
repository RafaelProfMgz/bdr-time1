"use client";

import { useSyncExternalStore } from "react";
import { encerrarSessao, restaurarSessao } from "@/lib/api";
import type { Sessao } from "@/lib/tipos";

// undefined = ainda verificando (ex.: logo após recarregar); null = sem sessão.
let sessaoAtual: Sessao | null | undefined = undefined;
let iniciou = false;
const assinantes = new Set<() => void>();
/** Só o id da empresa escolhida (não é segredo). O token fica com o SDK do Firebase. */
const CHAVE_EMPRESA = "traco:empresa-ativa";

function definir(sessao: Sessao | null) {
  sessaoAtual = sessao;
  assinantes.forEach((callback) => callback());
}

function empresaGuardada(empresas: Sessao["empresas"]): string | undefined {
  try {
    const id = localStorage.getItem(CHAVE_EMPRESA);
    return empresas.some((empresa) => empresa.id === id) ? (id ?? undefined) : undefined;
  } catch {
    return undefined;
  }
}

function guardarEmpresa(id: string | undefined) {
  try {
    if (id) localStorage.setItem(CHAVE_EMPRESA, id);
    else localStorage.removeItem(CHAVE_EMPRESA);
  } catch {
    // Sem localStorage (modo privado): vale até recarregar.
  }
}

function iniciar() {
  iniciou = true;
  try {
    // Chaves de versões antigas, que guardavam o token no navegador.
    sessionStorage.removeItem("traco:id-token");
    sessionStorage.removeItem("traco:cadastro-pendente");
    localStorage.removeItem("traco:sessao");
  } catch {
    // O navegador pode bloquear o acesso ao armazenamento.
  }
  restaurarSessao()
    .then((perfil) => {
      if (sessaoAtual !== undefined) return; // entrou ou saiu enquanto restaurava
      if (!perfil?.empresas.length) return definir(null);
      definir({
        nome: perfil.usuario.nome ?? perfil.usuario.email,
        email: perfil.usuario.email,
        empresas: perfil.empresas,
        empresaId: empresaGuardada(perfil.empresas),
      });
    })
    .catch(() => {
      if (sessaoAtual === undefined) definir(null);
    });
}

function assinar(callback: () => void) {
  if (!iniciou) iniciar();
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
  guardarEmpresa(sessao.empresaId);
  definir(sessao);
}

export function sair() {
  void encerrarSessao().catch(() => undefined);
  guardarEmpresa(undefined);
  definir(null);
}
