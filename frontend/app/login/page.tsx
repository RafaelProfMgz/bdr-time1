import type { Metadata } from "next";
import { LoginForm } from "@/components/LoginForm";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = {
  title: "Entrar · Traço",
};

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <Logo />
          <p className="text-muted">Referências técnicas de obras anteriores</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-6 shadow-xs">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
