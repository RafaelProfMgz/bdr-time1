import type { Metadata } from "next";
import { Inicio } from "@/components/comercial/Inicio";
import "./comercial.css";

export const metadata: Metadata = {
  title: "Início | TRAÇO",
  description: "Orçamentos em andamento, indicadores comerciais e qualidade do acervo.",
};

export default function Dashboard() {
  return <Inicio />;
}
