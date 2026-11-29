"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/Logo";
import { botao, campo, card } from "@/components/ui";
import { autenticar, firebaseConfigurado, firebaseLocal } from "@/lib/api";
import { entrar, useSessao } from "@/lib/armazenamento";

export default function Login() {
  const router = useRouter();
  const sessao = useSessao();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (sessao) router.replace("/projetar");
  }, [sessao, router]);

  async function aoEnviar(e: FormEvent) {
    e.preventDefault();
    if (enviando || !firebaseConfigurado) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setErro("Informe um e-mail válido.");
      return;
    }
    if (senha.length < 6) {
      setErro("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    setErro(null);

    setEnviando(true);
    try {
      const submitter = (e.nativeEvent as SubmitEvent).submitter;
      const criarContaLocal = submitter?.getAttribute("value") === "cadastro-local";
      const perfil = await autenticar(email.trim(), senha, criarContaLocal);
      entrar({
        nome: perfil.usuario.nome ?? perfil.usuario.email,
        email: perfil.usuario.email,
        empresas: perfil.empresas,
      });
      router.replace("/projetar");
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível entrar.");
    } finally {
      setEnviando(false);
    }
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
          {!firebaseConfigurado ? (
            <p role="alert" className="text-danger">Configure o Firebase para entrar na sua conta.</p>
          ) : null}
          <button type="submit" disabled={enviando || !firebaseConfigurado} className={botao.primario}>
            {enviando ? "Entrando…" : "Entrar"}
          </button>
          {firebaseLocal ? (
            <button type="submit" value="cadastro-local" disabled={enviando} className={botao.secundario}>
              Criar conta local
            </button>
          ) : null}
        </form>

      </div>
    </main>
  );
}
