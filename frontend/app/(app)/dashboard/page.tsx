import { Suspense } from "react";
import type { Metadata } from "next";
import { PainelComercial } from "@/components/comercial/PainelComercial";
import "./comercial.css";

export const metadata: Metadata = {
  title: "Painel de Orçamentos | TRAÇO",
  description: "Indicadores de propostas, conversão, segmentos e clientes da Gestão Comercial.",
};

export default function Dashboard() {
  return (
    <Suspense fallback={<p role="status">Carregando painel comercial…</p>}>
      <PainelComercial />
    </Suspense>
  );
}
