"use client";

import { PlayCircle } from "lucide-react";
import { useSyncExternalStore } from "react";
import { botao } from "@/components/ui";
import { celular } from "@/lib/instalacao";

// Conta pública da apresentação, só com dados fictícios. Os valores ficam nas variáveis da
// Vercel, nunca no repositório. Sem elas, o botão não existe.
const EMAIL_DEMO = process.env.NEXT_PUBLIC_DEMO_EMAIL;
const SENHA_DEMO = process.env.NEXT_PUBLIC_DEMO_SENHA;

const nada = () => () => {};

/**
 * Botão "Entrar na demonstração", só no celular (inclusive no app instalado). Serve para quem
 * leu o QR code no pitch entrar sem digitar. No computador não aparece.
 */
export function EntrarDemonstracao({ onEntrar, desabilitado }: {
  onEntrar: (email: string, senha: string) => void;
  desabilitado?: boolean;
}) {
  const noCelular = useSyncExternalStore(nada, celular, () => false);
  if (!EMAIL_DEMO || !SENHA_DEMO || !noCelular) return null;

  return (
    <div className="mt-6 flex flex-col gap-2 rounded-md border border-border bg-surface-muted p-3">
      <button
        type="button"
        disabled={desabilitado}
        onClick={() => onEntrar(EMAIL_DEMO, SENHA_DEMO)}
        className={`${botao.primario} h-11`}
      >
        <PlayCircle aria-hidden="true" className="size-4" />
        Entrar na demonstração
      </button>
      <p className="text-xs text-muted">Conta pública de apresentação, só com dados fictícios.</p>
    </div>
  );
}
