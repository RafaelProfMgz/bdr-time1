"use client";

import { Check, Copy, Download } from "lucide-react";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import "@/app/acesso.css";
import { botao } from "@/components/ui";
import { ambienteAtual, type Ambiente } from "@/lib/instalacao";

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const assinarModo = (aviso: () => void) => {
  const m = window.matchMedia("(display-mode: standalone)");
  m.addEventListener("change", aviso);
  return () => m.removeEventListener("change", aviso);
};

/**
 * Botão "Instalar o app", sempre visível. Com o pedido de instalação do navegador disponível,
 * abre o pedido do sistema; sem ele (iPhone, Firefox, já recusado), mostra o passo a passo.
 * Em navegador embutido (Instagram, Facebook etc.), onde não dá para instalar, pede para abrir
 * no Safari ou no Chrome. `passoAPasso` deixa as instruções abertas desde o início.
 */
export function InstalarApp({ passoAPasso = false }: { passoAPasso?: boolean }) {
  const ambiente = useSyncExternalStore<Ambiente | null>(assinarModo, ambienteAtual, () => null);
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [ajuda, setAjuda] = useState(passoAPasso);
  const [aceito, setAceito] = useState(false);
  const [copiado, setCopiado] = useState(false);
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

  async function copiarEndereco() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  if (ambiente === "instalado" || aceito) {
    return (
      <div className="flex flex-col gap-2">
        <button type="button" disabled className={`${botao.secundario} self-start`}>
          <Check aria-hidden="true" className="acesso-pop size-4 text-success" />
          App já instalado
        </button>
        <p className="text-sm text-muted">Abra o TRAÇO pelo ícone na tela inicial ou no menu de apps do aparelho.</p>
      </div>
    );
  }

  if (ambiente === "embutido") {
    return (
      <div role="note" className="flex flex-col gap-3 rounded-md border border-border bg-surface-muted px-3 py-3 text-sm">
        <p>
          Este navegador, aberto de dentro de outro app, não instala o TRAÇO. Toque no menu{" "}
          <strong className="font-medium">⋯</strong> e escolha <strong className="font-medium">Abrir no navegador</strong>{" "}
          (Safari no iPhone, Chrome no Android). Ou copie o endereço e cole lá.
        </p>
        <button type="button" onClick={() => void copiarEndereco()} className={`${botao.secundario} self-start`}>
          {copiado ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
          {copiado ? "Endereço copiado" : "Copiar endereço"}
        </button>
      </div>
    );
  }

  const mostrarAjuda = !evento && ajuda;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Instale o TRAÇO como app: abre em tela cheia, com ícone na tela inicial e atalhos para Planejar e Históricos.
      </p>
      {ambiente === "ios" ? null : (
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
      )}
      {mostrarAjuda || ambiente === "ios" ? (
        <div id={idAjuda} role="note" className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm">
          {ambiente === "ios" ? (
            <ol className="flex list-decimal flex-col gap-1 pl-5">
              <li>
                Abra esta página no <strong className="font-medium">Safari</strong>.
              </li>
              <li>
                Toque em <strong className="font-medium">Compartilhar</strong> (o quadrado com a seta para cima).
              </li>
              <li>
                Escolha <strong className="font-medium">Adicionar à Tela de Início</strong> e confirme.
              </li>
            </ol>
          ) : ambiente === "android" ? (
            <>
              No Chrome, toque no menu <strong className="font-medium">⋮</strong> e em{" "}
              <strong className="font-medium">Instalar app</strong> (ou{" "}
              <strong className="font-medium">Adicionar à tela inicial</strong>).
            </>
          ) : (
            <>
              Este navegador não ofereceu a instalação automática. No Chrome ou no Edge, use o ícone de instalar na
              barra de endereço ou o menu <strong className="font-medium">⋮ → Instalar TRAÇO</strong>.
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
