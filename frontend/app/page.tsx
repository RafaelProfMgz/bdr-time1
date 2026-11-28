"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSessao } from "@/lib/armazenamento";

export default function Inicio() {
  const sessao = useSessao();
  const router = useRouter();

  useEffect(() => {
    if (sessao === undefined) return;
    router.replace(sessao ? "/dashboard" : "/login");
  }, [sessao, router]);

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <p role="status" className="text-muted">
        Carregando…
      </p>
    </main>
  );
}
