"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { botao } from "@/components/ui";
import { sair, useSessao } from "@/lib/armazenamento";

const LINKS = [
  { href: "/dashboard", rotulo: "Dashboard" },
  { href: "/projetar", rotulo: "Planejar" },
] as const;

/** Cabeçalho das telas logadas. Sem sessão, volta ao login. */
export function AppShell({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  const router = useRouter();

  useEffect(() => {
    if (sessao === null) router.replace("/login");
  }, [sessao, router]);

  if (!sessao) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p role="status" className="text-muted">
          Carregando…
        </p>
      </main>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="no-print border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" aria-label="Traço, ir para o dashboard">
              <Logo />
            </Link>
            <Suspense fallback={<Navegacao caminho="" />}>
              <NavegacaoAtual />
            </Suspense>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-right leading-tight sm:block">
              <span className="block font-medium">{sessao.nome}</span>
              <span className="block text-xs text-muted">{sessao.empresa}</span>
            </span>
            <button type="button" onClick={sair} className={botao.pequeno}>
              Sair
            </button>
          </div>
        </div>
      </header>
      <div className="no-print border-b border-border bg-warning-bg">
        <p className="mx-auto max-w-7xl px-4 py-1.5 text-xs text-warning">
          Ambiente de demonstração com acervo fictício. Nenhum dado real de obra ou cliente.
        </p>
      </div>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-8">{children}</main>
    </div>
  );
}

function NavegacaoAtual() {
  return <Navegacao caminho={usePathname()} />;
}

function Navegacao({ caminho }: { caminho: string }) {
  return (
    <nav aria-label="Principal" className="flex gap-1">
      {LINKS.map((l) => {
        const ativo = caminho.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={ativo ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${ativo ? "bg-surface-muted" : "text-muted"}`}
          >
            {l.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
