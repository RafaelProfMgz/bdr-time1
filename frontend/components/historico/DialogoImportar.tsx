"use client";

import { Suspense, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/shadcn/dialog";
import { useParametrosUrl } from "@/hooks/use-parametro-url";

type Props = { titulo: string; descricao: string; children: ReactNode };

/** Diálogo de importação aberto por `?importar=1`. O conteúdo só monta com o diálogo aberto, então o fluxo recomeça a cada abertura. */
export function DialogoImportar(props: Props) {
  return (
    <Suspense fallback={null}>
      <DialogoInterno {...props} />
    </Suspense>
  );
}

function DialogoInterno({ titulo, descricao, children }: Props) {
  const { ler, escrever } = useParametrosUrl();
  return (
    <Dialog open={ler("importar") === "1"} onOpenChange={(abrir) => (abrir ? undefined : escrever({ importar: null }))}>
      <DialogContent
        className="app-shell max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto bg-surface sm:max-w-6xl"
        aria-describedby="importar-descricao"
      >
        <DialogHeader>
          <DialogTitle className="text-xl">{titulo}</DialogTitle>
          <DialogDescription id="importar-descricao">{descricao}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
