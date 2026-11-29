"use client";

import { Check, Download } from "lucide-react";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { botao } from "@/components/ui";

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const assinarModo = (aviso: () => void) => {
  const m = window.matchMedia("(display-mode: standalone)");
  m.addEventListener("change", aviso);
  return () => m.removeEventListener("change", aviso);
};
const instalado = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * Botão "Instalar o app", sempre visível. Com o pedido de instalação do navegador disponível,
 * abre o pedido do sistema; sem ele (iPhone, Firefox, já recusado), mostra o passo a passo.
 */
export function InstalarApp() {
  const jaInstalado = useSyncExternalStore(assinarModo, instalado, () => false);
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [ajuda, setAjuda] = useState(false);
  const [aceito, setAceito] = useState(false);
  const [ios] = useState(() => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent));
  const idAjuda = useId();

  useEffect(() => {
    const guardar = (e: Event) => {
      e.preventDefault();
      setEvento(e as EventoInstalar);
    };
    const instalou = () => {
      setEvento(null);
      setAceito(true);
    };
    window.addEventListener("beforeinstallprompt", guardar);
    window.addEventListener("appinstalled", instalou);
    return () => {
      window.removeEventListener("beforeinstallprompt", guardar);
      window.removeEventListener("appinstalled", instalou);
    };
  }, []);

  async function instalar() {
    if (!evento) {
      setAjuda((v) => !v);
      return;
    }
    await evento.prompt();
    const { outcome } = await evento.userChoice;
    setEvento(null); // o navegador só deixa usar o pedido uma vez
    if (outcome === "accepted") setAceito(true);
    else setAjuda(true);
  }

  if (jaInstalado || aceito) {
    return (
      <div className="flex flex-col gap-2">
        <button type="button" disabled className={`${botao.secundario} self-start`}>
          <Check aria-hidden="true" className="size-4" />
          App já instalado
        </button>
        <p className="text-sm text-muted">Abra o TRAÇO pelo ícone na tela inicial ou no menu de apps do aparelho.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Instale o TRAÇO como app: abre em tela cheia, com ícone na tela inicial e atalhos para Planejar e Orçamentos.
      </p>
      <button
        type="button"
        onClick={() => void instalar()}
        aria-expanded={evento ? undefined : ajuda}
        aria-controls={evento ? undefined : idAjuda}
        className={`${botao.primario} h-11 self-start`}
      >
        <Download aria-hidden="true" className="size-4" />
        Instalar o app
      </button>
      {!evento && ajuda ? (
        <div id={idAjuda} role="note" className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm">
          {ios ? (
            <>
              No iPhone ou iPad, abra no <strong className="font-medium">Safari</strong>, toque em{" "}
              <strong className="font-medium">Compartilhar</strong> e depois em{" "}
              <strong className="font-medium">Adicionar à Tela de Início</strong>.
            </>
          ) : (
            <>
              Este navegador não ofereceu a instalação automática. No Chrome ou no Edge, use o ícone de instalar na
              barra de endereço ou o menu <strong className="font-medium">⋮ → Instalar TRAÇO</strong>. No Android, use{" "}
              <strong className="font-medium">⋮ → Adicionar à tela inicial</strong>.
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
