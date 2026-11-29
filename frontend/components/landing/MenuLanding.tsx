"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SeletorTema } from "@/components/app/SeletorTema";

const LINKS = [
  ["#produto", "Produto"],
  ["#como-funciona", "Como funciona"],
  ["#seguranca", "Segurança"],
  ["#faq", "FAQ"],
] as const;

const FOCO =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Menu compacto da landing. Mantém apenas a divulgação móvel no bundle do cliente. */
export function MenuLanding() {
  const [aberto, setAberto] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;

    function fecharAoClicarFora(evento: PointerEvent) {
      if (!containerRef.current?.contains(evento.target as Node)) {
        setAberto(false);
      }
    }

    function fecharComEscape(evento: KeyboardEvent) {
      if (evento.key !== "Escape") return;
      setAberto(false);
      botaoRef.current?.focus();
    }

    document.addEventListener("pointerdown", fecharAoClicarFora);
    document.addEventListener("keydown", fecharComEscape);

    return () => {
      document.removeEventListener("pointerdown", fecharAoClicarFora);
      document.removeEventListener("keydown", fecharComEscape);
    };
  }, [aberto]);

  function fechar() {
    setAberto(false);
  }

  return (
    <div ref={containerRef} className="relative xl:hidden">
      <button
        ref={botaoRef}
        type="button"
        aria-expanded={aberto}
        aria-controls="menu-landing"
        aria-label={aberto ? "Fechar menu" : "Abrir menu"}
        onClick={() => setAberto((valor) => !valor)}
        className={`inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border-input bg-surface px-3 font-medium text-foreground hover:bg-surface-muted ${FOCO}`}
      >
        {aberto ? (
          <X aria-hidden="true" className="size-5" strokeWidth={1.75} />
        ) : (
          <Menu aria-hidden="true" className="size-5" strokeWidth={1.75} />
        )}
        <span>Menu</span>
      </button>

      {aberto ? (
        <div
          id="menu-landing"
          className="absolute top-full right-0 z-50 mt-2 max-h-[calc(100dvh-5rem)] w-[min(calc(100vw-2rem),20rem)] overflow-y-auto rounded-lg border border-border bg-surface p-3 shadow-lg"
        >
          <nav aria-label="Navegação móvel" className="flex flex-col gap-1">
            {LINKS.map(([href, rotulo]) => (
              <a
                key={href}
                href={href}
                onClick={fechar}
                className={`flex min-h-11 items-center rounded-md px-3 font-medium text-foreground hover:bg-surface-muted ${FOCO}`}
              >
                {rotulo}
              </a>
            ))}
          </nav>

          <div className="my-3 border-t border-border" />

          <div className="flex items-center justify-between gap-3 px-1">
            <span className="font-medium text-foreground">Tema</span>
            <SeletorTema className="[&>button]:h-10 [&>button]:w-10" />
          </div>

          <Link
            href="/cadastro"
            onClick={fechar}
            className={`mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-md bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary-hover ${FOCO}`}
          >
            Solicitar acesso
          </Link>
        </div>
      ) : null}
    </div>
  );
}
