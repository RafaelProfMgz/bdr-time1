"use client";

import { PaginaDeErro } from "@/components/PaginaDeErro";
import "./globals.css";

export default function ErroGlobal({ retry }: { retry: () => void }) {
  return (
    <html lang="pt-BR">
      <body>
        <PaginaDeErro codigo={500} aoTentarNovamente={retry} />
      </body>
    </html>
  );
}
