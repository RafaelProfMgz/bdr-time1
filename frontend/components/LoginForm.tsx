"use client";

import { FirebaseError } from "firebase/app";
import { sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useSessao } from "@/components/AuthProvider";
import { firebaseConfigurado, getFirebaseAuth } from "@/lib/firebase";

type Modo = "entrar" | "recuperar";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function mensagemDoFirebase(erro: unknown): string {
  const codigo = erro instanceof FirebaseError ? erro.code : "";
  switch (codigo) {
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "E-mail ou senha incorretos.";
    case "auth/invalid-email":
      return "Informe um e-mail válido.";
    case "auth/user-disabled":
      return "Esta conta está bloqueada. Fale com o administrador da sua empresa.";
    case "auth/too-many-requests":
      return "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.";
    case "auth/network-request-failed":
      return "Sem conexão com o servidor de login. Verifique sua internet.";
    default:
      return "Não foi possível entrar agora. Tente de novo em instantes.";
  }
}

const campo =
  "h-10 w-full rounded-md border bg-surface px-3 text-sm text-foreground outline-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function LoginForm() {
  const router = useRouter();
  const { usuario } = useSessao();
  const [modo, setModo] = useState<Modo>("entrar");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erroEmail, setErroEmail] = useState<string | null>(null);
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Já logado: vai direto para o início.
  useEffect(() => {
    if (usuario) router.replace("/");
  }, [usuario, router]);

  function validarEmail(valor: string): string | null {
    if (!valor.trim()) return "Informe seu e-mail.";
    if (!EMAIL.test(valor.trim())) return "Informe um e-mail válido.";
    return null;
  }

  function validarSenha(valor: string): string | null {
    return valor ? null : "Informe sua senha.";
  }

  function trocarModo(novo: Modo) {
    setModo(novo);
    setErroGeral(null);
    setErroSenha(null);
    setAviso(null);
  }

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErroGeral(null);
    setAviso(null);
    const eEmail = validarEmail(email);
    const eSenha = modo === "entrar" ? validarSenha(senha) : null;
    setErroEmail(eEmail);
    setErroSenha(eSenha);
    if (eEmail || eSenha) return;

    setEnviando(true);
    try {
      const auth = getFirebaseAuth();
      if (modo === "entrar") {
        await signInWithEmailAndPassword(auth, email.trim(), senha);
        router.replace("/");
      } else {
        await sendPasswordResetEmail(auth, email.trim());
        // Mesma resposta exista ou não a conta (proteção contra enumeração de e-mail).
        setAviso(
          "Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. " +
            "Confira também a caixa de spam.",
        );
      }
    } catch (erro) {
      setErroGeral(mensagemDoFirebase(erro));
    } finally {
      setEnviando(false);
    }
  }

  if (!firebaseConfigurado) {
    return (
      <div role="alert" className="rounded-md border-l-4 border-warning bg-warning-bg p-3 text-warning">
        <p className="font-semibold">Login indisponível</p>
        <p className="mt-1">
          O Firebase não está configurado neste ambiente. Preencha as variáveis{" "}
          <code className="font-mono text-xs">NEXT_PUBLIC_FIREBASE_*</code> no{" "}
          <code className="font-mono text-xs">.env.local</code>.
        </p>
      </div>
    );
  }

  const titulo = modo === "entrar" ? "Entrar" : "Recuperar senha";

  return (
    <form noValidate onSubmit={enviar} className="flex flex-col gap-4" aria-labelledby="titulo-login">
      <div>
        <h1 id="titulo-login" className="text-xl font-semibold">
          {titulo}
        </h1>
        {modo === "recuperar" && (
          <p className="mt-1 text-muted">
            Informe o e-mail da sua conta. Enviaremos um link para criar uma nova senha.
          </p>
        )}
      </div>

      {erroGeral && (
        <div role="alert" className="rounded-md border-l-4 border-danger bg-surface-muted p-3">
          <p className="font-semibold text-danger">Não foi possível continuar</p>
          <p className="mt-1">{erroGeral}</p>
        </div>
      )}
      {aviso && (
        <div role="status" className="rounded-md border-l-4 border-success bg-surface-muted p-3">
          <p className="font-semibold text-success">Verifique seu e-mail</p>
          <p className="mt-1">{aviso}</p>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="email" className="font-medium">
          E-mail
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => email && setErroEmail(validarEmail(email))}
          aria-invalid={erroEmail ? true : undefined}
          aria-describedby={erroEmail ? "email-erro" : undefined}
          className={`${campo} ${erroEmail ? "border-danger" : "border-border-input"}`}
        />
        {erroEmail && (
          <p id="email-erro" className="text-xs text-danger">
            {erroEmail}
          </p>
        )}
      </div>

      {modo === "entrar" && (
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="senha" className="font-medium">
              Senha
            </label>
            <button
              type="button"
              onClick={() => trocarModo("recuperar")}
              className="rounded text-xs text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Esqueci minha senha
            </button>
          </div>
          <input
            id="senha"
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            onBlur={() => erroSenha && setErroSenha(validarSenha(senha))}
            aria-invalid={erroSenha ? true : undefined}
            aria-describedby={erroSenha ? "senha-erro" : undefined}
            className={`${campo} ${erroSenha ? "border-danger" : "border-border-input"}`}
          />
          {erroSenha && (
            <p id="senha-erro" className="text-xs text-danger">
              {erroSenha}
            </p>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={enviando}
        className="h-10 rounded-md bg-primary px-4 font-medium text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-50 disabled:hover:bg-primary"
      >
        {enviando ? "Carregando…" : modo === "entrar" ? "Entrar" : "Enviar link"}
      </button>

      {modo === "recuperar" && (
        <button
          type="button"
          onClick={() => trocarModo("entrar")}
          className="h-10 rounded-md border border-border-input px-4 font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Voltar para o login
        </button>
      )}
    </form>
  );
}
