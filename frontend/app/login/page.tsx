"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/Logo";
import { botao, campo, card } from "@/components/ui";
import { autenticar, autenticarComProvedor, guardarCadastroPendente, type Provedor } from "@/lib/api";
import { entrar, useSessao } from "@/lib/armazenamento";

// Login pelo Firebase Auth: e-mail/senha e Google (Microsoft comentado, futura implementação). O backend valida o ID token em /auth/me.

type Perfil = Awaited<ReturnType<typeof autenticar>>;

export default function Login() {
  const router = useRouter();
  const sessao = useSessao();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (sessao) router.replace("/dashboard");
  }, [sessao, router]);

  async function entrarCom(obterPerfil: () => Promise<Perfil>, via: "senha" | Provedor) {
    if (enviando) return;
    setErro(null);
    setEnviando(true);
    try {
      const perfil = await obterPerfil();
      if (!perfil.empresas.length) {
        // Conta sem empresa (ex.: primeiro acesso com Google ou Microsoft): completa o cadastro.
        guardarCadastroPendente({ nome: perfil.usuario.nome, email: perfil.usuario.email, via });
        router.push("/cadastro");
        return;
      }
      entrar({
        nome: perfil.usuario.nome ?? perfil.usuario.email,
        email: perfil.usuario.email,
        empresas: perfil.empresas,
      });
      router.replace("/dashboard");
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível entrar.");
    } finally {
      setEnviando(false);
    }
  }

  function entrarComProvedor(provedor: Provedor) {
    void entrarCom(() => autenticarComProvedor(provedor), provedor);
  }

  function aoEnviar(e: FormEvent) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setErro("Informe um e-mail válido.");
      return;
    }
    if (senha.length < 6) {
      setErro("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    void entrarCom(() => autenticar(email.trim(), senha), "senha");
  }

  return (
    <>
    <title>Entrar | TRAÇO</title>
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
          <button type="submit" disabled={enviando} className={botao.primario}>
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
            disabled={enviando}
            className={botao.secundario}
            onClick={() => entrarComProvedor("google")}
          >
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="size-[18px] shrink-0">
              <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.89-1.74 2.98-4.3 2.98-7.36Z" />
              <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.51c-.9.6-2.05.97-3.38.97-2.6 0-4.81-1.76-5.6-4.12H3.06v2.59A10 10 0 0 0 12 22Z" />
              <path fill="#FBBC05" d="M6.4 13.92a6 6 0 0 1 0-3.84V7.49H3.06a10 10 0 0 0 0 9.02l3.34-2.59Z" />
              <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.83 1.5L18.7 4.6A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.94 5.49l3.34 2.59C7.19 7.72 9.4 5.96 12 5.96Z" />
            </svg>
            Entrar com Google
          </button>
          {/*
            Futura implementação: login com Microsoft. Reativar quando o provedor
            "microsoft.com" estiver habilitado no Firebase (lib/api.ts já trata o fluxo).
          <button
            type="button"
            disabled={enviando}
            className={botao.secundario}
            onClick={() => entrarComProvedor("microsoft")}
          >
            <svg aria-hidden="true" focusable="false" viewBox="0 0 21 21" className="size-[18px] shrink-0">
              <path fill="#F25022" d="M0 0h10v10H0z" />
              <path fill="#7FBA00" d="M11 0h10v10H11z" />
              <path fill="#00A4EF" d="M0 11h10v10H0z" />
              <path fill="#FFB900" d="M11 11h10v10H11z" />
            </svg>
            Entrar com Microsoft
          </button>
          */}
        </div>

        <p className="mt-6 text-center text-sm text-muted">
          Ainda não tem conta?{" "}
          <Link href="/cadastro" className="font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            Criar conta
          </Link>
        </p>
      </div>
    </main>
    </>
  );
}
