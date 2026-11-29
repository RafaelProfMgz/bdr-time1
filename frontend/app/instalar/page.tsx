import type { Metadata } from "next";
import Link from "next/link";
import { InstalarApp } from "@/components/app/InstalarApp";
import { LayoutDeAcesso } from "@/components/app/LayoutDeAcesso";
import { QrInstalar } from "@/components/app/QrInstalar";
import { Logo } from "@/components/Logo";
import { card } from "@/components/ui";

export const metadata: Metadata = {
  title: "Instalar o app | TRAÇO",
  description: "Instale o TRAÇO no celular: abre em tela cheia, com ícone na tela inicial.",
};

/** Página pública de instalação do PWA. É o destino do QR code mostrado na apresentação. */
export default function Instalar() {
  return (
    <LayoutDeAcesso
      sobretitulo="App no celular"
      titulo="Leve o histórico das obras para o canteiro."
      descricao="Aponte a câmera do celular para o QR code e instale o TRAÇO. Não precisa de loja de apps."
      pontos={[
        "Abre em tela cheia, com ícone na tela inicial.",
        "Mesma conta e mesmos dados do computador.",
        "Atualiza sozinho: não há versão para baixar de novo.",
      ]}
    >
      <div className={`${card} w-full max-w-md p-6 sm:p-8`}>
        <Link href="/" aria-label="TRAÇO, ir para a página inicial" className="lg:hidden">
          <Logo />
        </Link>
        <h1 id="titulo-formulario" className="mt-6 text-2xl font-semibold tracking-tight lg:mt-0">
          Instalar o TRAÇO
        </h1>

        <div className="mt-6">
          <InstalarApp passoAPasso />
        </div>

        {/* No celular, quem está aqui já leu o QR; ele só aparece em telas maiores. */}
        <div className="mt-8 hidden flex-col items-center gap-2 border-t border-border pt-6 sm:flex">
          <p className="text-sm text-muted">Está no computador? Leia com o celular:</p>
          <QrInstalar />
        </div>

        <p className="mt-8 border-t border-border pt-6 text-sm text-muted">
          {process.env.NEXT_PUBLIC_DEMO_EMAIL && process.env.NEXT_PUBLIC_DEMO_SENHA
            ? "Depois de instalar, abra o app pelo ícone e toque em Entrar na demonstração."
            : "Depois de instalar, abra o app pelo ícone e entre com a sua conta."}{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-2 hover:underline">
            Entrar
          </Link>
        </p>
      </div>
    </LayoutDeAcesso>
  );
}
