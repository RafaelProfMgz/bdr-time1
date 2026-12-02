import { BarrasDoLogo } from "@/components/guia/BarrasDoLogo";

/** Carregamento em tela cheia, com as barras do logo se montando. */
export function TelaCarregando({ titulo = "Abrindo o Traço…", detalhe }: { titulo?: string; detalhe?: string }) {
  return (
    <main className="app-shell carregando-tela" role="status" aria-live="polite">
      <BarrasDoLogo grande montando />
      <p className="mt-2 text-lg font-semibold">{titulo}</p>
      {detalhe ? <p className="text-muted">{detalhe}</p> : null}
    </main>
  );
}
