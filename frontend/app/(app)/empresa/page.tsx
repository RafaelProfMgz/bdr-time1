"use client";

import { PainelEmpresa } from "@/components/app/PainelEmpresa";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";

export default function Empresa() {
  const empresa = empresaAtiva(useSessao());

  return (
    <>
      <title>Empresa | TRAÇO</title>
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Empresa</h1>
        {empresa ? <p className="mt-1 text-muted wrap-anywhere">{empresa.nome}</p> : null}
      </header>
      <PainelEmpresa />
    </>
  );
}
