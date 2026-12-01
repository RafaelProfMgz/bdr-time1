import { Building2, ClipboardCheck, FileText, Gauge, Home, Library, MessageSquareText, Package, Tags, Warehouse, type LucideIcon } from "lucide-react";

export type ItemNavegacao = { href: string; rotulo: string; curto: string; icone: LucideIcon };

export const INICIO: ItemNavegacao = { href: "/dashboard", rotulo: "Início", curto: "Início", icone: Home };
export const PLANEJAR: ItemNavegacao = { href: "/projetar", rotulo: "Planejar", curto: "Planejar", icone: MessageSquareText };
export const ORCAMENTOS: ItemNavegacao = { href: "/historicos", rotulo: "Orçamentos", curto: "Orçamentos", icone: FileText };
export const OBRAS: ItemNavegacao = { href: "/obras", rotulo: "Obras", curto: "Obras", icone: Building2 };
export const FORNECEDORES: ItemNavegacao = { href: "/fornecedores", rotulo: "Fornecedores", curto: "Fornecedores", icone: Package };
export const PRECOS: ItemNavegacao = { href: "/precos", rotulo: "Tabela de preços", curto: "Preços", icone: Tags };
export const REVISAO: ItemNavegacao = { href: "/revisao", rotulo: "Revisão em lote", curto: "Revisão", icone: ClipboardCheck };

/** Destino do botão "Novo orçamento" fixo no topo do menu. */
export const NOVO_ORCAMENTO = PLANEJAR.href;

/** Menu lateral (desktop). */
export const GRUPOS_MENU: { rotulo: string; itens: ItemNavegacao[] }[] = [
  { rotulo: "Trabalho", itens: [INICIO, PLANEJAR, ORCAMENTOS] },
  { rotulo: "Acervo", itens: [OBRAS, FORNECEDORES, PRECOS, REVISAO] },
];

/** Barra inferior do celular: 4 telas + "Mais", que abre o restante e as configurações. */
export const ABAS_CELULAR: ItemNavegacao[] = [INICIO, PLANEJAR, ORCAMENTOS, OBRAS];
export const MAIS_CELULAR: ItemNavegacao[] = [FORNECEDORES, PRECOS, REVISAO];

/** Legado: só a página /acervo, que sai de cena quando for removida (lib/rotas.ts). */
export const ACERVO: ItemNavegacao[] = [
  OBRAS,
  { href: "/armazens", rotulo: "Armazéns", curto: "Armazéns", icone: Warehouse },
  FORNECEDORES,
  PRECOS,
  REVISAO,
  { href: "/painel", rotulo: "Painel de métricas", curto: "Métricas", icone: Gauge },
];
export const ACERVO_CELULAR: ItemNavegacao = { href: "/acervo", rotulo: "Acervo", curto: "Acervo", icone: Library };
