"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

export type OpcoesEscrita = {
  /** `push` cria uma entrada no histórico (abrir painel); `replace` não (filtros, abas). Padrão: replace. */
  modo?: "replace" | "push";
};

/** Valores novos por chave; `null`, `undefined` ou "" removem o parâmetro. */
export type Alteracoes = Record<string, string | null | undefined>;

/**
 * Lê e escreve vários parâmetros da URL sem rolar a página.
 *
 * Usa `useSearchParams`: o componente que chama este hook precisa estar dentro de um `<Suspense>`
 * (a página inteira fica dinâmica sem ele, e o build com cacheComponents falha).
 * A escrita parte de `window.location.search`, não do valor renderizado, para que duas escritas
 * seguidas no mesmo tick não percam uma à outra.
 */
export function useParametrosUrl() {
  const router = useRouter();
  const caminho = usePathname();
  const atuais = useSearchParams();

  const escrever = useCallback(
    (alteracoes: Alteracoes, { modo = "replace" }: OpcoesEscrita = {}) => {
      const proximos = new URLSearchParams(window.location.search);
      for (const [chave, valor] of Object.entries(alteracoes)) {
        if (valor === null || valor === undefined || valor === "") proximos.delete(chave);
        else proximos.set(chave, valor);
      }
      // A vírgula é legível em listas (?comparar=1,2) e válida em query string.
      const texto = proximos.toString().replace(/%2C/g, ",");
      const destino = texto ? `${caminho}?${texto}` : caminho;
      if (modo === "push") router.push(destino, { scroll: false });
      else router.replace(destino, { scroll: false });
    },
    [router, caminho],
  );

  return { parametros: atuais, ler: (chave: string) => atuais.get(chave), escrever };
}

/** Um único parâmetro: `const [aba, definirAba] = useParametroUrl("aba")`. */
export function useParametroUrl(chave: string) {
  const { ler, escrever } = useParametrosUrl();
  const definir = useCallback(
    (valor: string | null | undefined, opcoes?: OpcoesEscrita) => escrever({ [chave]: valor }, opcoes),
    [escrever, chave],
  );
  return [ler(chave), definir] as const;
}
