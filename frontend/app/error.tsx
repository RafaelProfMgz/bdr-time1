"use client";

import { PaginaDeErro } from "@/components/PaginaDeErro";

export default function ErroDaPagina({ retry }: { retry: () => void }) {
  return <PaginaDeErro codigo={500} aoTentarNovamente={retry} />;
}
