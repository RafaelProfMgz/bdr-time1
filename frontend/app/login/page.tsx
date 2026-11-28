"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/Logo";
import { botao, campo, card } from "@/components/ui";
import { entrar, useSessao } from "@/lib/armazenamento";
import type { Sessao } from "@/lib/tipos";

// Login da demonstração (M1). A troca pelo Firebase Auth (e-mail/senha, Google e Microsoft)
// mantém esta tela e só muda o que acontece em `entrarCom`.

const EMPRESA_DEMO = "Construtora Demonstração";

function nomeDoEmail(email: string) {
  const local = email.split("@")[0] ?? "";
  const nome = local.replace(/[._-]+/g, " ").trim();
  return nome ? nome.replace(/\b\w/g, (c) => c.toUpperCase()) : "Orçamentista";
}

export default function Login() {
  const router = useRouter();
  const sessao = useSessao();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (sessao) router.replace("/dashboard");
  }, [sessao, router]);

  function entrarCom(metodo: Sessao["metodo"], emailUsado: string) {
    entrar({ nome: nomeDoEmail(emailUsado), email: emailUsado, empresa: EMPRESA_DEMO, metodo });
    router.replace("/dashboard");
  }

  function aoEnviar(e: FormEvent) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setErro("Informe um e-mail válido.");
      return;
    }
    if (senha.length < 6) {
      setErro("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    setErro(null);
    entrarCom("senha", email);
  }

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className={`${card} w-full max-w-sm p-6`}>
        <Logo />
        <h1 className="mt-6 text-xl font-semibold">Entrar</h1>
        <p className="mt-1 text-muted">O histórico da obra a serviço do próximo orçamento.</p>

        <form onSubmit={aoEnviar} noValidate className="mt-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="email" className="font-medium">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby={erro ? "erro-login" : undefined}
              className={`${campo} h-10`}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="senha" className="font-medium">
              Senha
            </label>
            <input
              id="senha"
              type="password"
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              aria-describedby={erro ? "erro-login" : undefined}
              className={`${campo} h-10`}
            />
          </div>
          {erro ? (
            <p id="erro-login" role="alert" className="text-xs text-danger">
              {erro}
            </p>
          ) : null}
          <button type="submit" className={botao.primario}>
            Entrar
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-muted">
          <span className="h-px flex-1 bg-border" />
          ou
          <span className="h-px flex-1 bg-border" />
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            className={botao.secundario}
            onClick={() => entrarCom("google", "orcamentista@demo.traco.app")}
          >
            Entrar com Google
          </button>
          <button
            type="button"
            className={botao.secundario}
            onClick={() => entrarCom("microsoft", "orcamentista@demo.traco.app")}
          >
            Entrar com Microsoft
          </button>
        </div>

        <p className="mt-6 text-xs text-muted">
          Demonstração: qualquer e-mail e senha com 6 caracteres entram na empresa fictícia.
        </p>
      </div>
    </main>
  );
}
