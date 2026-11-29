import { Suspense } from "react";
import type { Metadata } from "next";
import { PainelAcervo } from "@/components/painel/PainelAcervo";
import "./painel.css";

export const metadata: Metadata = {
  title: "Painel de Orçamentos | Traço",
  description: "Indicadores de obras, itens revisados e orçamentos da empresa, calculados a partir do banco do Traço.",
};

export default function Dashboard() {
  return (
    <Suspense fallback={<p role="status">Carregando painel…</p>}>
      <PainelAcervo />
    </Suspense>
  );
}
