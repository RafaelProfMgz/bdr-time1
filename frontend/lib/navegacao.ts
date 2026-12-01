import { Building2, ClipboardCheck, Gauge, Library, Package, Tags, Warehouse, type LucideIcon } from "lucide-react";

export type ItemNavegacao = { href: string; rotulo: string; curto: string; icone: LucideIcon };

/** Telas do acervo: na barra lateral como grupo; no celular, atalho único para /acervo. */
export const ACERVO: ItemNavegacao[] = [
  { href: "/obras", rotulo: "Obras", curto: "Obras", icone: Building2 },
  { href: "/armazens", rotulo: "Armazéns", curto: "Armazéns", icone: Warehouse },
  { href: "/fornecedores", rotulo: "Fornecedores", curto: "Fornecedores", icone: Package },
  { href: "/precos", rotulo: "Tabela de preços", curto: "Preços", icone: Tags },
  { href: "/revisao", rotulo: "Revisão em lote", curto: "Revisão", icone: ClipboardCheck },
  { href: "/painel", rotulo: "Painel de métricas", curto: "Métricas", icone: Gauge },
];

export const ACERVO_CELULAR: ItemNavegacao = { href: "/acervo", rotulo: "Acervo", curto: "Acervo", icone: Library };
