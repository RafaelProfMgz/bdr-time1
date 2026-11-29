"use client";

import { Building2, ChevronRight, History, Home, MessageSquareText, Pin, PinOff, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { iniciais, PainelConta } from "@/components/app/PainelConta";
import { Logo } from "@/components/Logo";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/shadcn/dialog";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/shadcn/sidebar";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { ACERVO, ACERVO_CELULAR, type ItemNavegacao } from "@/lib/navegacao";

const LINKS: ItemNavegacao[] = [
  { href: "/dashboard", rotulo: "Dashboard", curto: "Início", icone: Home },
  { href: "/projetar", rotulo: "Planejar", curto: "Planejar", icone: MessageSquareText },
  { href: "/historicos", rotulo: "Históricos", curto: "Históricos", icone: History },
];
const EMPRESA: ItemNavegacao = { href: "/empresa", rotulo: "Empresa", curto: "Empresa", icone: Building2 };
const CONTA: ItemNavegacao = { href: "/conta", rotulo: "Conta", curto: "Conta", icone: UserRound };

const GRUPOS = [
  { rotulo: "Área de trabalho", itens: [...LINKS, EMPRESA] },
  { rotulo: "Acervo", itens: ACERVO },
];

function paginaAtiva(caminho: string, href: string) {
  return caminho === href || caminho.startsWith(`${href}/`);
}

// Menu fixado por padrão. Quem recolhe o menu pode abrir ao passar o mouse.
const CHAVE_FIXADO = "traco:menu-fixado";
const EVENTO_FIXADO = "traco:menu-fixado";
const ESPERA_ABRIR_MS = 120;
const ESPERA_FECHAR_MS = 280;

function lerFixado() {
  try {
    return localStorage.getItem(CHAVE_FIXADO) !== "0";
  } catch {
    return true;
  }
}

function gravarFixado(valor: boolean) {
  try {
    localStorage.setItem(CHAVE_FIXADO, valor ? "1" : "0");
  } catch {
    // sem localStorage: vale até recarregar
  }
  window.dispatchEvent(new Event(EVENTO_FIXADO));
}

function useFixado() {
  return useSyncExternalStore(
    (aviso) => {
      window.addEventListener(EVENTO_FIXADO, aviso);
      return () => window.removeEventListener(EVENTO_FIXADO, aviso);
    },
    lerFixado,
    () => false,
  );
}

/**
 * Moldura das telas logadas, sem cabeçalho. Desktop: sidebar (shadcn) que abre ao passar o mouse
 * e pode ser fixado. Celular e app instalado: barra de abas fixa embaixo. Sem sessão, volta ao login.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  const router = useRouter();
  const fixado = useFixado();
  const [espiando, setEspiando] = useState(false);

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

  const empresa = empresaAtiva(sessao);

  return (
    <div className="app-shell flex flex-1 flex-col">
      <SidebarProvider
        open={fixado || espiando}
        onOpenChange={(aberto) => {
          // Ctrl/Cmd + B e a borda do menu alternam o "fixado".
          gravarFixado(aberto);
          setEspiando(false);
        }}
        data-espiando={!fixado && espiando ? "true" : undefined}
        className="min-h-dvh"
      >
        <a
          href="#conteudo"
          className="sr-only rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
        >
          Pular para o conteúdo
        </a>

        <Suspense fallback={<MenuLateral caminho="" fixado={fixado} aoEspiar={setEspiando} />}>
          <MenuLateralAtual fixado={fixado} aoEspiar={setEspiando} />
        </Suspense>

        <SidebarInset
          id="conteudo"
          tabIndex={-1}
          key={`${sessao.email}:${empresa?.id ?? ""}`}
          className="min-w-0 bg-background outline-none"
        >
          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:px-8 md:py-8">
            {children}
          </div>
        </SidebarInset>

        <Suspense fallback={<BarraDeAbas caminho="" />}>
          <BarraDeAbasAtual />
        </Suspense>
      </SidebarProvider>
    </div>
  );
}

type PropsMenu = { fixado: boolean; aoEspiar: (v: boolean) => void };

function MenuLateralAtual(props: PropsMenu) {
  return <MenuLateral caminho={usePathname()} {...props} />;
}

/** Sidebar do desktop: abre ao passar o mouse (ou com foco do teclado) e pode ser fixado. */
function MenuLateral({ caminho, fixado, aoEspiar }: PropsMenu & { caminho: string }) {
  const sessao = useSessao();
  const { state } = useSidebar();
  const recolhido = state === "collapsed";
  const [contaAberta, setContaAberta] = useState(false);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (relogio.current) clearTimeout(relogio.current);
  }, []);

  if (!sessao) return null;
  const empresa = empresaAtiva(sessao);

  function agendar(valor: boolean) {
    if (fixado) return;
    if (relogio.current) clearTimeout(relogio.current);
    relogio.current = setTimeout(() => aoEspiar(valor), valor ? ESPERA_ABRIR_MS : ESPERA_FECHAR_MS);
  }

  return (
    <aside
      aria-label="Menu lateral"
      className="contents"
      onMouseEnter={() => agendar(true)}
      onMouseLeave={() => agendar(false)}
      onFocus={() => agendar(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) agendar(false);
      }}
    >
      <Sidebar collapsible="icon" className="no-print border-sidebar-border">
        <SidebarHeader className="px-3 pt-5 pb-4 group-data-[collapsible=icon]:px-2">
          <div className="flex h-9 items-center justify-between gap-2">
            <Link
              href="/dashboard"
              aria-label="TRAÇO, ir para o dashboard"
              className="inline-flex h-9 items-center rounded-md px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring group-data-[collapsible=icon]:px-1"
            >
              {recolhido ? (
                <span aria-hidden="true" className="flex flex-col gap-[3px] py-1">
                  <span className="block h-[4px] w-2 rounded-sm bg-accent" />
                  <span className="block h-[4px] w-4 rounded-sm bg-primary" />
                  <span className="block h-[4px] w-6 rounded-sm bg-foreground" />
                </span>
              ) : (
                <Logo />
              )}
            </Link>
            {!recolhido ? (
              <button
                type="button"
                onClick={() => {
                  gravarFixado(!fixado);
                  aoEspiar(false);
                }}
                aria-pressed={fixado}
                title={fixado ? "Desafixar: o menu abre ao passar o mouse (Ctrl + B)" : "Fixar o menu aberto (Ctrl + B)"}
                className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {fixado ? <PinOff aria-hidden="true" className="size-4" /> : <Pin aria-hidden="true" className="size-4" />}
                <span className="sr-only">{fixado ? "Desafixar menu" : "Fixar menu aberto"}</span>
              </button>
            ) : null}
          </div>
        </SidebarHeader>

        <SidebarContent className="min-w-0 gap-0 overflow-x-hidden py-1">
          <nav aria-label="Navegação principal">
            {GRUPOS.map(({ rotulo, itens }, indice) => (
              <div key={rotulo}>
                {indice > 0 ? <SidebarSeparator className="mx-4 my-3 data-[orientation=horizontal]:w-auto group-data-[collapsible=icon]:mx-2" /> : null}
                <SidebarGroup aria-label={rotulo} role="group" className="px-3 py-0 group-data-[collapsible=icon]:px-2">
                  <SidebarGroupLabel aria-hidden="true" className="mb-1.5 px-3 font-semibold text-muted group-data-[collapsible=icon]:mb-0">
                    {rotulo}
                  </SidebarGroupLabel>
                  <SidebarMenu>
                    {itens.map((item) => {
                      const ativo = paginaAtiva(caminho, item.href);
                      return (
                        <SidebarMenuItem key={item.href}>
                          <SidebarMenuButton
                            asChild
                            isActive={ativo}
                            tooltip={item.rotulo}
                            className="relative h-10 gap-3 px-3 data-[active=true]:bg-primary-soft data-[active=true]:font-semibold data-[active=true]:text-[var(--primary-text)] data-[active=true]:before:absolute data-[active=true]:before:inset-y-2 data-[active=true]:before:left-0 data-[active=true]:before:w-0.5 data-[active=true]:before:rounded-full data-[active=true]:before:bg-primary"
                          >
                            <Link href={item.href} aria-current={ativo ? "page" : undefined}>
                              <item.icone aria-hidden="true" strokeWidth={ativo ? 2 : 1.75} />
                              <span>{item.rotulo}</span>
                            </Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroup>
              </div>
            ))}
          </nav>
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border px-3 py-3 group-data-[collapsible=icon]:px-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                onClick={() => setContaAberta(true)}
                aria-haspopup="dialog"
                aria-expanded={contaAberta}
                className="h-12 gap-2.5 bg-surface-muted px-2 hover:bg-primary-soft"
              >
                <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {iniciais(sessao.nome)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col text-left leading-tight">
                  <span className="truncate font-medium">{sessao.nome}</span>
                  <span className="truncate text-xs text-muted">{empresa?.nome ?? sessao.email}</span>
                </span>
                <ChevronRight aria-hidden="true" className="text-muted group-data-[collapsible=icon]:hidden" />
                <span className="sr-only">, abrir conta e preferências</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <Dialog open={contaAberta} onOpenChange={setContaAberta}>
        <DialogContent className="app-shell bg-surface sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Sua conta</DialogTitle>
            <DialogDescription>Dados da empresa, preferências deste aparelho e saída.</DialogDescription>
          </DialogHeader>
          <PainelConta aoNavegar={() => setContaAberta(false)} />
        </DialogContent>
      </Dialog>
    </aside>
  );
}

function BarraDeAbasAtual() {
  return <BarraDeAbas caminho={usePathname()} />;
}

/** Abas inferiores no celular: alvo de toque grande, rótulo sempre visível e respeito à barra de gestos. */
function BarraDeAbas({ caminho }: { caminho: string }) {
  return (
    <nav
      aria-label="Principal (celular)"
      className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-surface/85 md:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {[...LINKS, ACERVO_CELULAR, CONTA].map((l) => {
          const ativo =
            paginaAtiva(caminho, l.href) ||
            (l === ACERVO_CELULAR && ACERVO.some((a) => paginaAtiva(caminho, a.href))) ||
            (l === CONTA && paginaAtiva(caminho, EMPRESA.href));
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={ativo ? "page" : undefined}
                className={`group flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-xs font-medium focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring ${ativo ? "text-primary" : "text-muted"}`}
              >
                <span className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors ${ativo ? "bg-primary-soft" : "group-active:bg-surface-muted"}`}>
                  <l.icone aria-hidden="true" className="size-[22px]" strokeWidth={ativo ? 2.25 : 1.75} />
                </span>
                {l.curto}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
