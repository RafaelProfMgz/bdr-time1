"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useParametrosUrl } from "@/hooks/use-parametro-url";

const LARGURAS = { sm: "24rem", md: "32rem", lg: "44rem" } as const;
const CONSULTA_DESKTOP = "(min-width: 1280px)";

function assinarDesktop(aviso: () => void) {
  const mql = window.matchMedia(CONSULTA_DESKTOP);
  mql.addEventListener("change", aviso);
  return () => mql.removeEventListener("change", aviso);
}

/** true a partir de 1280 px. No servidor é false: o painel só existe depois que a URL pede. */
function useDesktopLargo() {
  return useSyncExternalStore(assinarDesktop, () => window.matchMedia(CONSULTA_DESKTOP).matches, () => false);
}

export type PropsPainelLateral = {
  /** Parâmetro da URL que abre o painel; o valor é passado a `children`. Padrão: `id`. */
  parametro?: string;
  /** Nome acessível do painel (obrigatório: leitor de tela anuncia ao abrir). */
  titulo: string;
  descricao?: string;
  /** `sm` 24rem, `md` 32rem, `lg` 44rem, ou qualquer comprimento CSS. Em telas estreitas ocupa a largura toda. */
  largura?: keyof typeof LARGURAS | (string & {});
  /**
   * `auto` (padrão): modal com fundo escurecido abaixo de 1280 px e lateral sem fundo, sem prender o
   * foco e com a lista ainda clicável, a partir de 1280 px. `modal` força sempre modal.
   */
  modo?: "auto" | "modal";
  /** Parâmetros extras removidos da URL ao fechar (ex.: `["aba"]` de um painel com abas próprias). */
  limparAoFechar?: string[];
  children: (valor: string) => ReactNode;
  className?: string;
};

/**
 * Painel lateral controlado por parâmetro da URL: `?id=123` abre, Esc ou o botão Fechar removem.
 * Links para abrir usam `href="?id=123"` (ou `rotas.obras({ id })`); o botão Voltar do navegador fecha o painel.
 *
 * Acessibilidade: role=dialog com título; no modo modal o foco fica preso e volta ao elemento que abriu;
 * no modo lateral o foco vai para o painel ao abrir, volta ao gatilho ao fechar e Tab continua alcançando a página.
 * Movimento: 200 ms ease-out (classe `painel-lateral` em globals.css), sem animação com reduced-motion.
 */
export function PainelLateral(props: PropsPainelLateral) {
  return (
    <Suspense fallback={null}>
      <PainelLateralInterno {...props} />
    </Suspense>
  );
}

function PainelLateralInterno({
  parametro = "id",
  titulo,
  descricao,
  largura = "md",
  modo = "auto",
  limparAoFechar = [],
  children,
  className = "",
}: PropsPainelLateral) {
  const { ler, escrever } = useParametrosUrl();
  const valor = ler(parametro);
  const largo = useDesktopLargo();
  const lateral = modo === "auto" && largo;
  // Mantém o último valor durante a animação de saída, para o conteúdo não sumir antes do painel.
  const [ultimo, definirUltimo] = useState<string | null>(null);
  if (valor && valor !== ultimo) definirUltimo(valor);

  const aberto = Boolean(valor);
  const exibido = valor ?? ultimo;
  const comprimento = largura in LARGURAS ? LARGURAS[largura as keyof typeof LARGURAS] : largura;

  // Lateral: reserva a largura do painel à direita da página (lida por AppShell) em vez de sobrepor o conteúdo.
  const reservar = lateral && aberto;
  useEffect(() => {
    if (!reservar) return;
    const raiz = document.documentElement;
    raiz.style.setProperty("--painel-reservado", `min(100vw, ${comprimento})`);
    return () => {
      raiz.style.removeProperty("--painel-reservado");
    };
  }, [reservar, comprimento]);

  function fechar() {
    escrever({ [parametro]: null, ...Object.fromEntries(limparAoFechar.map((c) => [c, null])) });
  }

  return (
    <Dialog.Root open={aberto} onOpenChange={(abrir) => (abrir ? undefined : fechar())} modal={!lateral}>
      <Dialog.Portal>
        {!lateral ? <Dialog.Overlay className="painel-lateral-fundo fixed inset-0 z-50 bg-black/50" /> : null}
        <Dialog.Content
          {...(descricao ? {} : { "aria-describedby": undefined })}
          onInteractOutside={(e) => {
            // Lateral: a lista ao lado continua clicável e troca o `id` sem fechar o painel.
            if (lateral) e.preventDefault();
          }}
          style={{ width: `min(100vw, ${comprimento})` }}
          className={`painel-lateral app-shell no-print fixed inset-y-0 right-0 z-50 flex flex-col border-l border-border bg-surface text-foreground shadow-xl outline-none ${lateral ? "shadow-none" : ""} ${className}`}
        >
          <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="text-xl font-semibold wrap-anywhere">{titulo}</Dialog.Title>
              {descricao ? <Dialog.Description className="mt-1 text-sm text-muted">{descricao}</Dialog.Description> : null}
            </div>
            <Dialog.Close
              aria-label="Fechar painel"
              className="-mr-2 inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted transition-colors duration-150 ease-out hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <X aria-hidden="true" className="size-5" />
            </Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{exibido ? children(exibido) : null}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
