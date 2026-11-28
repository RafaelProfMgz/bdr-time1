"use client";

import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { firebaseConfigurado, getFirebaseAuth } from "@/lib/firebase";

type EstadoSessao = {
  /** undefined = ainda verificando; null = sem sessão. */
  usuario: User | null | undefined;
  sair: () => Promise<void>;
};

const SessaoContext = createContext<EstadoSessao | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<User | null | undefined>(
    firebaseConfigurado ? undefined : null,
  );

  useEffect(() => {
    if (!firebaseConfigurado) return;
    return onAuthStateChanged(getFirebaseAuth(), setUsuario);
  }, []);

  async function sair() {
    // Logout é só do Firebase; o backend não guarda sessão.
    if (firebaseConfigurado) await signOut(getFirebaseAuth());
  }

  return <SessaoContext value={{ usuario, sair }}>{children}</SessaoContext>;
}

export function useSessao(): EstadoSessao {
  const ctx = useContext(SessaoContext);
  if (!ctx) throw new Error("useSessao precisa estar dentro de <AuthProvider>");
  return ctx;
}
