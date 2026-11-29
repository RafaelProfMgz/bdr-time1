"use client";

import { useSyncExternalStore } from "react";

// Tema escolhido pelo usuário. "sistema" segue o aparelho (prefers-color-scheme).
export type Tema = "claro" | "escuro" | "sistema";

export const CHAVE_TEMA = "traco:tema";
const EVENTO = "traco:tema";

/** Script que roda no <head>, antes da primeira pintura, para não piscar o tema errado. */
export const SCRIPT_TEMA = `(function(){try{var t=localStorage.getItem("${CHAVE_TEMA}");var d=document.documentElement;if(t==="claro")d.dataset.theme="light";else if(t==="escuro")d.dataset.theme="dark";}catch(e){}})();`;

function ler(): Tema {
  try {
    const t = localStorage.getItem(CHAVE_TEMA);
    return t === "claro" || t === "escuro" ? t : "sistema";
  } catch {
    return "sistema";
  }
}

export function aplicarTema(tema: Tema) {
  const raiz = document.documentElement;
  if (tema === "sistema") delete raiz.dataset.theme;
  else raiz.dataset.theme = tema === "escuro" ? "dark" : "light";
  try {
    if (tema === "sistema") localStorage.removeItem(CHAVE_TEMA);
    else localStorage.setItem(CHAVE_TEMA, tema);
  } catch {
    // Sem localStorage (modo privado): vale só nesta aba.
  }
  window.dispatchEvent(new Event(EVENTO));
}

function assinar(aviso: () => void) {
  window.addEventListener(EVENTO, aviso);
  window.addEventListener("storage", aviso);
  return () => {
    window.removeEventListener(EVENTO, aviso);
    window.removeEventListener("storage", aviso);
  };
}

export function useTema(): Tema {
  return useSyncExternalStore(assinar, ler, () => "sistema");
}
