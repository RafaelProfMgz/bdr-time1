"use client";

import { Ellipsis, Plus, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { ConfiguracoesDialog } from "@/components/ConfiguracoesDialog";
import { BarrasDoLogo } from "@/components/guia/BarrasDoLogo";
import { TelaCarregando } from "@/components/guia/TelaCarregando";
import { consultarAcervo } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import {
  FORNECEDORES,
  INICIO,
  OBRAS,
  ORCAMENTOS,
  PLANEJAR,
  PRECOS,
  REVISAO,
  type ItemNavegacao,
} from "@/lib/navegacao";
import type { Painel } from "@/lib/painel";

function paginaAtiva(caminho: string, href: string) {
  return caminho === href || caminho.startsWith(`${href}/`);
}

const NOVO: ItemNavegacao = { ...PLANEJAR, rotulo: "Novo orçamento", curto: "Novo", icone: Plus };
const TRILHO: ItemNavegacao[] = [INICIO, NOVO, ORCAMENTOS, OBRAS, FORNECEDORES, PRECOS, REVISAO];
const ABAS: ItemNavegacao[] = [INICIO, NOVO, ORCAMENTOS, REVISAO];
const MAIS: ItemNavegacao[] = [OBRAS, FORNECEDORES, PRECOS];

/** Quantas linhas esperam revisão. Falha em silêncio: o contador só some. */
function usePendentesDeRevisao(naRevisao: boolean) {
  const empresa = empresaAtiva(useSessao());
  const empresaId = empresa?.id ?? null;
  const [pendentes, setPendentes] = useState(0);

  useEffect(() => {
    if (!empresaId) return;
    const abortar = new AbortController();
    consultarAcervo<Painel>(empresaId, "/painel", abortar.signal)
      .then((d) => {
        if (!abortar.signal.aborted) setPendentes(d.revisao.pendentes);
      })
      .catch(() => {
        if (!abortar.signal.aborted) setPendentes(0);
      });
    return () => abortar.abort();
  }, [empresaId, naRevisao]);

  return pendentes;
}

/**
 * Moldura das telas logadas. Trilho lateral de 92 px a partir de 760 px; abaixo disso, menu de baixo
 * com "Mais". Sem sessão, volta ao login.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  const router = useRouter();

  useEffect(() => {
    if (sessao === null) router.replace("/login");
  }, [sessao, router]);

  if (!sessao) return <TelaCarregando />;

  const empresa = empresaAtiva(sessao);

  return (
    <div className="app-shell flex flex-1 flex-col">
      <div className="shell-raiz">
        <a
          href="#conteudo"
          className="sr-only rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
        >
          Pular para o conteúdo
        </a>

        <Suspense fallback={<Menus caminho="" />}>
          <MenusAtuais />
        </Suspense>

        <main
          id="conteudo"
          tabIndex={-1}
          key={`${sessao.email}:${empresa?.id ?? ""}`}
          className="min-w-0 flex-1 bg-background outline-none xl:pr-[var(--painel-reservado,0px)]"
        >
          <div className="area-conteudo">{children}</div>
        </main>

        <ConfiguracoesDialog />
      </div>
    </div>
  );
}

function MenusAtuais() {
  return <Menus caminho={usePathname()} />;
}

function Contador({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <>
      <span className="item-menu-contador" aria-hidden="true">
        {n > 99 ? "99+" : n}
      </span>
      <span className="sr-only">, {n} pendentes</span>
    </>
  );
}

function ItemLink({ item, caminho, pendentes = 0, aoClicar }: { item: ItemNavegacao; caminho: string; pendentes?: number; aoClicar?: () => void }) {
  const ativo = paginaAtiva(caminho, item.href);
  return (
    <Link
      href={item.href}
      onClick={aoClicar}
      aria-current={ativo ? "page" : undefined}
      className="item-menu"
    >
      <item.icone aria-hidden="true" strokeWidth={ativo ? 2.25 : 1.75} />
      <span>{item.curto}</span>
      {item.rotulo.startsWith(item.curto) ? <span className="sr-only">{item.rotulo.slice(item.curto.length)}</span> : null}
      <Contador n={pendentes} />
    </Link>
  );
}

function Menus({ caminho }: { caminho: string }) {
  const pendentes = usePendentesDeRevisao(paginaAtiva(caminho, REVISAO.href));
  const [maisAberto, setMaisAberto] = useState(false);
  const botaoMais = useRef<HTMLButtonElement>(null);
  const painelMais = useRef<HTMLDivElement>(null);
  const emMais = MAIS.some((i) => paginaAtiva(caminho, i.href));

  useEffect(() => {
    if (!maisAberto) return;
    painelMais.current?.querySelector<HTMLElement>("a")?.focus();
    function aoTeclar(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setMaisAberto(false);
      botaoMais.current?.focus();
    }
    function aoClicarFora(e: MouseEvent) {
      const alvo = e.target as Node;
      if (painelMais.current?.contains(alvo) || botaoMais.current?.contains(alvo)) return;
      setMaisAberto(false);
    }
    function aoSairDoFoco(e: FocusEvent) {
      const destino = e.relatedTarget as Node | null;
      if (!destino) return;
      if (painelMais.current?.contains(destino) || botaoMais.current?.contains(destino)) return;
      setMaisAberto(false);
    }
    const painel = painelMais.current;
    const botao = botaoMais.current;
    document.addEventListener("keydown", aoTeclar);
    document.addEventListener("mousedown", aoClicarFora);
    painel?.addEventListener("focusout", aoSairDoFoco);
    botao?.addEventListener("focusout", aoSairDoFoco);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.removeEventListener("mousedown", aoClicarFora);
      painel?.removeEventListener("focusout", aoSairDoFoco);
      botao?.removeEventListener("focusout", aoSairDoFoco);
    };
  }, [maisAberto]);

  return (
    <>
      <nav aria-label="Menu principal" className="trilho no-print">
        <Link href={INICIO.href} aria-label="TRAÇO, ir para o início" className="trilho-logo">
          <BarrasDoLogo />
        </Link>
        {TRILHO.map((item) => (
          <ItemLink key={item.href} item={item} caminho={caminho} pendentes={item === REVISAO ? pendentes : 0} />
        ))}
        <Link href="?config=conta" scroll={false} aria-haspopup="dialog" className="item-menu trilho-fim">
          <Settings aria-hidden="true" strokeWidth={1.75} />
          <span>Ajustes</span>
        </Link>
      </nav>

      <nav aria-label="Menu principal (celular)" className="menu-baixo no-print">
        {ABAS.map((item) => (
          <ItemLink
            key={item.href}
            item={item}
            caminho={caminho}
            pendentes={item === REVISAO ? pendentes : 0}
            aoClicar={() => setMaisAberto(false)}
          />
        ))}
        <button
          ref={botaoMais}
          type="button"
          className="item-menu"
          aria-expanded={maisAberto}
          aria-controls="mais-painel"
          aria-current={emMais ? "true" : undefined}
          onClick={() => setMaisAberto((v) => !v)}
        >
          <Ellipsis aria-hidden="true" strokeWidth={emMais ? 2.25 : 1.75} />
          <span>Mais</span>
        </button>
      </nav>

      <div ref={painelMais} id="mais-painel" className="mais-painel no-print" hidden={!maisAberto}>
        {MAIS.map((item) => (
          <ItemLink key={item.href} item={item} caminho={caminho} aoClicar={() => setMaisAberto(false)} />
        ))}
        <Link
          href="?config=conta"
          scroll={false}
          aria-haspopup="dialog"
          className="item-menu"
          onClick={() => setMaisAberto(false)}
        >
          <Settings aria-hidden="true" strokeWidth={1.75} />
          <span>Ajustes</span>
        </Link>
      </div>
    </>
  );
}
