"use client";

import { PainelConta } from "@/components/app/PainelConta";
import { card } from "@/components/ui";

export default function Conta() {
  return (
    <>
      <title>Conta | Traço</title>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Conta</h1>
        <p className="mt-1 text-muted">Seus dados, a empresa ativa e as preferências deste aparelho.</p>
      </div>
      <div className={`${card} max-w-2xl p-5`}>
        <PainelConta />
      </div>
    </>
  );
}
