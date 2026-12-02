"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BarrasCarregando } from "@/components/app/BarrasCarregando";
import { LayoutDeAcesso } from "@/components/app/LayoutDeAcesso";
import { Logo } from "@/components/Logo";
import { botao, campo, card } from "@/components/ui";
import { enviarRedefinicaoDeSenha } from "@/lib/api";

const LINK =
  "font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function FormularioRecuperarSenha() {
  const [email, setEmail] = useState(useSearchParams().get("email") ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviadoPara, setEnviadoPara] = useState<string | null>(null);

  async function aoEnviar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setErro(null);
    const endereco = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(endereco)) {
      setErro("Digite o e-mail completo, por exemplo ana@construtora.com.br.");
      return;
    }
    setEnviando(true);
    try {
      await enviarRedefinicaoDeSenha(endereco);
      setEnviadoPara(endereco);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível solicitar o link.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <LayoutDeAcesso
      sobretitulo="Acesso"
      titulo="Volte a entrar em poucos minutos."
      pontos={[
        "O link chega no e-mail da sua conta.",
        "Ele vale por pouco tempo e só uma vez.",
        "Sua senha antiga para de valer quando você cria a nova.",
      ]}
    >
      <div className={`${card} w-full max-w-sm p-6 sm:p-8`}>
        <Logo className="lg:hidden" />
        {enviadoPara ? (
          <div role="status" className="mt-6 flex flex-col gap-4 lg:mt-0">
            <span className="inline-flex size-11 items-center justify-center rounded-full bg-primary-soft text-primary">
              <MailCheck aria-hidden="true" className="size-5" />
            </span>
            <h1 id="titulo-formulario" className="text-xl font-semibold">Confira seu e-mail</h1>
            <p className="text-muted">
              Se houver uma conta para <strong className="font-medium text-foreground break-all">{enviadoPara}</strong>, você
              receberá um link para definir a senha. Veja também a caixa de spam.
            </p>
            <Link href="/login" className={botao.primario}>Voltar para entrar</Link>
            <button type="button" onClick={() => setEnviadoPara(null)} className={`${botao.fantasma} self-center`}>
              Usar outro e-mail
            </button>
          </div>
        ) : (
          <>
            <h1 id="titulo-formulario" className="mt-6 text-xl font-semibold lg:mt-0">Recuperar senha</h1>
            <p className="mt-1 text-muted">Digite o e-mail da sua conta. Vamos enviar um link para você criar uma nova senha.</p>
            <form onSubmit={aoEnviar} noValidate className="mt-6 flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label htmlFor="email" className="font-medium">E-mail</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-describedby={erro ? "erro-recuperar" : undefined}
                  aria-invalid={erro ? true : undefined}
                  className={`${campo} h-10`}
                />
              </div>
              {erro ? (
                <p id="erro-recuperar" role="alert" className="text-xs text-danger">{erro}</p>
              ) : null}
              <button type="submit" disabled={enviando} aria-busy={enviando || undefined} className={botao.primario}>
                {enviando ? <BarrasCarregando /> : null}
                Enviar link
              </button>
            </form>
            <p className="mt-6 text-center text-sm text-muted">
              Lembrou a senha? <Link href="/login" className={LINK}>Entrar</Link>
            </p>
          </>
        )}
      </div>
    </LayoutDeAcesso>
  );
}
