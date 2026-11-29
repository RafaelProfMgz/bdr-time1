import { Suspense } from "react";
import type { Metadata } from "next";
import { ComeceAqui } from "@/components/ComeceAqui";
import { PainelComercial } from "@/components/comercial/PainelComercial";
import "./comercial.css";

export const metadata: Metadata = {
  title: "Painel de Orçamentos | Traço",
  description: "Indicadores de propostas, conversão, segmentos e clientes da Gestão Comercial.",
};

export default function Dashboard() {
  return (
    <>
      <ComeceAqui />
      <Suspense fallback={<p role="status">Carregando painel comercial…</p>}>
        <PainelComercial />
      </Suspense>
    </>
  );
}
