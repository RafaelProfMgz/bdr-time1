"use client";

import { useSyncExternalStore } from "react";

// Idioma da interface. Hoje só o português está traduzido; os demais aparecem como "em breve".
export type Idioma = "pt-BR" | "en" | "es";

export const IDIOMAS: { valor: Idioma; rotulo: string; disponivel: boolean }[] = [
  { valor: "pt-BR", rotulo: "Português (Brasil)", disponivel: true },
  { valor: "en", rotulo: "English", disponivel: false },
  { valor: "es", rotulo: "Español", disponivel: false },
];

const CHAVE = "traco:idioma";
const EVENTO = "traco:idioma";

function ler(): Idioma {
  try {
    const v = localStorage.getItem(CHAVE);
    return IDIOMAS.some((i) => i.valor === v && i.disponivel) ? (v as Idioma) : "pt-BR";
  } catch {
    return "pt-BR";
  }
}

export function escolherIdioma(idioma: Idioma) {
  if (!IDIOMAS.find((i) => i.valor === idioma)?.disponivel) return;
  try {
    localStorage.setItem(CHAVE, idioma);
  } catch {
    // sem localStorage: vale só nesta aba
  }
  document.documentElement.lang = idioma;
  window.dispatchEvent(new Event(EVENTO));
}

export function useIdioma(): Idioma {
  return useSyncExternalStore(
    (aviso) => {
      window.addEventListener(EVENTO, aviso);
      return () => window.removeEventListener(EVENTO, aviso);
    },
    ler,
    () => "pt-BR",
  );
}
