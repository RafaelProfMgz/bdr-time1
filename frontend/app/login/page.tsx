"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { FundoQuadriculado } from "@/components/FundoQuadriculado";
import { Logo } from "@/components/Logo";
import { botao, campo, card } from "@/components/ui";
import { autenticar, autenticarComProvedor, guardarCadastroPendente, type Provedor } from "@/lib/api";
import { entrar, useSessao } from "@/lib/armazenamento";

// Login pelo Firebase Auth: e-mail/senha, Google e Microsoft. O backend valida o ID token em /auth/me.

type Perfil = Awaited<ReturnType<typeof autenticar>>;

const PRINCIPIOS = [
  "Todo número tem origem",
  "Nada é presumido",
  "A decisão técnica continua humana",
] as const;

export default function Login() {
  const router = useRouter();
  const sessao = useSessao();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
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
    setMostrarSenha(false);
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
      <title>Entrar | Traço</title>
      <main className="grid flex-1 lg:grid-cols-2">
        <section
          aria-labelledby="slogan-login"
          className="relative hidden overflow-hidden border-r border-border bg-surface lg:flex"
        >
          <FundoQuadriculado className="opacity-60" />
          <div className="relative z-10 mx-auto flex w-full max-w-xl flex-col px-12 py-12 xl:px-16 xl:py-16">
            <Logo animado className="self-start" />
            <div className="my-auto py-16">
              <p className="text-xs font-semibold tracking-[0.14em] text-primary uppercase">
                Orçamentos inteligentes
              </p>
              <p
                id="slogan-login"
                className="mt-5 max-w-lg text-4xl leading-tight font-semibold tracking-tight text-balance xl:text-5xl"
              >
                O histórico da obra a serviço do próximo orçamento.
              </p>
              <ul className="mt-10 flex flex-col gap-4 text-base text-muted">
                {PRINCIPIOS.map((principio) => (
                  <li key={principio} className="flex items-center gap-3">
                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
                    {principio}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section aria-labelledby="titulo-login" className="flex items-center justify-center p-4 sm:p-8 lg:p-12">
          <div className={`${card} w-full max-w-sm p-6 sm:p-8`}>
            <Logo className="lg:hidden" />
            <h1 id="titulo-login" className="mt-6 text-xl font-semibold lg:mt-0">
              Entrar
            </h1>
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
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <input
                    id="senha"
                    type={mostrarSenha ? "text" : "password"}
                    autoComplete="current-password"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    aria-describedby={erro ? "erro-login" : undefined}
                    className={`${campo} h-10 min-w-0`}
                  />
                  <button
                    type="button"
                    aria-pressed={mostrarSenha}
                    aria-controls="senha"
                    disabled={enviando}
                    className={botao.secundario}
                    onClick={() => setMostrarSenha((visivel) => !visivel)}
                  >
                    {mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                  </button>
                </div>
              </div>
              {erro ? (
                <p id="erro-login" role="alert" className="text-xs text-danger">
                  {erro}
                </p>
              ) : null}
              <button type="submit" disabled={enviando} className={botao.primario}>
                {enviando ? "Entrando…" : "Entrar"}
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
                <svg
                  aria-hidden="true"
                  focusable="false"
                  viewBox="0 0 24 24"
                  className="size-[18px] shrink-0"
                >
                  <path
                    fill="#4285F4"
                    d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.89-1.74 2.98-4.3 2.98-7.36Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.51c-.9.6-2.05.97-3.38.97-2.6 0-4.81-1.76-5.6-4.12H3.06v2.59A10 10 0 0 0 12 22Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M6.4 13.92a6 6 0 0 1 0-3.84V7.49H3.06a10 10 0 0 0 0 9.02l3.34-2.59Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.96c1.47 0 2.79.5 3.83 1.5L18.7 4.6A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.94 5.49l3.34 2.59C7.19 7.72 9.4 5.96 12 5.96Z"
                  />
                </svg>
                Entrar com Google
              </button>
              <button
                type="button"
                disabled={enviando}
                className={botao.secundario}
                onClick={() => entrarComProvedor("microsoft")}
              >
                <svg
                  aria-hidden="true"
                  focusable="false"
                  viewBox="0 0 21 21"
                  className="size-[18px] shrink-0"
                >
                  <path fill="#F25022" d="M0 0h10v10H0z" />
                  <path fill="#7FBA00" d="M11 0h10v10H11z" />
                  <path fill="#00A4EF" d="M0 11h10v10H0z" />
                  <path fill="#FFB900" d="M11 11h10v10H11z" />
                </svg>
                Entrar com Microsoft
              </button>
            </div>

            <p className="mt-6 text-center text-sm text-muted">
              Ainda não tem conta?{" "}
              <Link
                href="/cadastro"
                className="font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Criar conta
              </Link>
            </p>
          </div>
        </section>
      </main>
    </>
  );
}
