"use client";

import Link from "next/link";
import { botao } from "@/components/ui";
import { useSessao } from "@/lib/armazenamento";

/** Botão de acesso: "Entrar" para visitantes, "Ir para o dashboard" para quem já tem sessão. */
export function AcessoApp({ variante = "primario", className = "", semSeta = false }: { variante?: "primario" | "pequeno"; className?: string; semSeta?: boolean }) {
  const sessao = useSessao();
  const logado = Boolean(sessao);
  return (
    <Link href={logado ? "/dashboard" : "/login"} className={`${botao[variante]} ${className}`}>
      {logado ? "Ir para o dashboard" : "Entrar no TRAÇO"}
      {semSeta ? null : (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
      )}
    </Link>
  );
}

/** CTA de cadastro: some quando já há sessão. */
export function CriarConta({ className = "" }: { className?: string }) {
  const sessao = useSessao();
  if (sessao) return null;
  return (
    <Link href="/cadastro" className={`${botao.secundario} ${className}`}>
      Criar conta
    </Link>
  );
}
