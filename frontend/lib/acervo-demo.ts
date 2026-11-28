import type { Fundacao, ItemPlanilha, Obra, Tipologia } from "@/lib/tipos";

// ACERVO FICTÍCIO para demonstração. Nenhum dado, preço ou cliente da BDR (o repositório é público).
// As obras usam dois modelos de planilha diferentes (descrições abreviadas, aço em t ou kg)
// para exercitar a normalização de descrições e unidades. Quando a API estiver no ar,
// estes dados vêm do Postgres/Meilisearch e este arquivo deixa de ser usado.

type ModeloPlanilha = "A" | "B";

type Base = {
  id: string;
  nome: string;
  tipologia: Tipologia;
  cidade: string | null;
  uf: string | null;
  ano: number;
  comprimento: number | null;
  largura: number | null;
  altura: number | null;
  area: number | null;
  capacidade: number | null;
  fundacao: Fundacao | null;
  modelo: ModeloPlanilha;
  /** Itens que a planilha não traz. */
  semItens?: string[];
  /** Itens cujo custo não consta na planilha. */
  semCusto?: string[];
};

type Insumo = {
  chave: string;
  taxa: number; // quantidade por m² de área
  custo: number; // R$ por unidade do modelo A, base 2022
  casas: number;
  A: { descricao: string; unidade: string };
  B: { descricao: string; unidade: string; fator: number };
};

const INSUMOS: Insumo[] = [
  { chave: "escavacao", taxa: 0.35, custo: 32, casas: 2, A: { descricao: "Escavação mecânica de valas", unidade: "m³" }, B: { descricao: "Escav. mecânica", unidade: "m3", fator: 1 } },
  { chave: "concreto-magro", taxa: 0.03, custo: 430, casas: 2, A: { descricao: "Concreto magro e=5 cm", unidade: "m³" }, B: { descricao: "Conc. magro (lastro)", unidade: "m3", fator: 1 } },
  { chave: "concreto-fck30", taxa: 0.19, custo: 620, casas: 2, A: { descricao: "Concreto usinado fck 30 MPa", unidade: "m³" }, B: { descricao: "Conc. fck=30MPa bombeado", unidade: "m3", fator: 1 } },
  { chave: "aco-ca50", taxa: 14.5, custo: 8.9, casas: 2, A: { descricao: "Aço CA-50 cortado e dobrado", unidade: "kg" }, B: { descricao: "Aço CA 50", unidade: "t", fator: 1000 } },
  { chave: "aco-ca60", taxa: 2.4, custo: 9.4, casas: 2, A: { descricao: "Aço CA-60 Ø 5,0 mm", unidade: "kg" }, B: { descricao: "Aço CA 60", unidade: "t", fator: 1000 } },
  { chave: "forma", taxa: 0.85, custo: 78, casas: 2, A: { descricao: "Fôrma de madeira para fundação", unidade: "m²" }, B: { descricao: "Forma madeira compensada", unidade: "m2", fator: 1 } },
  { chave: "estaca-helice", taxa: 1.25, custo: 145, casas: 2, A: { descricao: "Estaca hélice contínua Ø 40 cm", unidade: "m" }, B: { descricao: "Estaca helice continua D40", unidade: "m", fator: 1 } },
  { chave: "estaca-pre", taxa: 1.1, custo: 120, casas: 2, A: { descricao: "Estaca pré-moldada 25x25 cm", unidade: "m" }, B: { descricao: "Estaca pre-moldada 25x25", unidade: "m", fator: 1 } },
  { chave: "estrutura", taxa: 22, custo: 14.5, casas: 2, A: { descricao: "Estrutura metálica de cobertura", unidade: "kg" }, B: { descricao: "Estr. metálica cobertura", unidade: "kg", fator: 1 } },
  { chave: "telha", taxa: 1.18, custo: 68, casas: 2, A: { descricao: "Telha metálica trapezoidal TP-40", unidade: "m²" }, B: { descricao: "Telha trapezoidal galvalume", unidade: "m2", fator: 1 } },
  { chave: "piso", taxa: 0.98, custo: 95, casas: 2, A: { descricao: "Piso industrial de concreto e=15 cm", unidade: "m²" }, B: { descricao: "Piso de concreto armado", unidade: "m2", fator: 1 } },
];

/** Custos variam por ano; obras do mesmo ano repetem o custo (dá moda real nas estatísticas). */
const FATOR_ANO: Record<number, number> = { 2019: 0.78, 2020: 0.84, 2021: 0.92, 2022: 1, 2023: 1.06 };

const BASES: Base[] = [
  { id: "arm-01", nome: "ARM-01 Sorriso/MT", tipologia: "Armazém graneleiro", cidade: "Sorriso", uf: "MT", ano: 2021, comprimento: 120, largura: 40, altura: 14, area: 4800, capacidade: 60000, fundacao: "Estaca hélice contínua", modelo: "A" },
  { id: "arm-02", nome: "ARM-02 Rio Verde/GO", tipologia: "Armazém graneleiro", cidade: "Rio Verde", uf: "GO", ano: 2022, comprimento: 100, largura: 36, altura: 12, area: 3600, capacidade: 45000, fundacao: "Estaca hélice contínua", modelo: "A" },
  { id: "arm-03", nome: "ARM-03 Cascavel/PR", tipologia: "Armazém graneleiro", cidade: "Cascavel", uf: "PR", ano: 2019, comprimento: 80, largura: 30, altura: 11, area: 2400, capacidade: 28000, fundacao: "Estaca pré-moldada", modelo: "B", semItens: ["concreto-magro"] },
  { id: "arm-04", nome: "ARM-04 Dourados/MS", tipologia: "Armazém graneleiro", cidade: "Dourados", uf: "MS", ano: 2023, comprimento: 130, largura: 42, altura: 15, area: 5460, capacidade: 70000, fundacao: "Estaca hélice contínua", modelo: "A" },
  { id: "arm-05", nome: "ARM-05 Luís Eduardo Magalhães/BA", tipologia: "Armazém graneleiro", cidade: "Luís Eduardo Magalhães", uf: "BA", ano: 2022, comprimento: 110, largura: 38, altura: null, area: null, capacidade: null, fundacao: "Estaca hélice contínua", modelo: "A", semCusto: ["telha"] },
  { id: "arm-06", nome: "ARM-06 Palmas/TO", tipologia: "Armazém graneleiro", cidade: "Palmas", uf: "TO", ano: 2020, comprimento: 90, largura: 32, altura: 12, area: 2880, capacidade: 35000, fundacao: null, modelo: "B" },
  { id: "arm-07", nome: "ARM-07 Cruz Alta/RS", tipologia: "Armazém graneleiro", cidade: "Cruz Alta", uf: "RS", ano: 2021, comprimento: 60, largura: 25, altura: 10, area: 1500, capacidade: 15000, fundacao: "Estaca pré-moldada", modelo: "B", semItens: ["aco-ca60"] },
  { id: "arm-08", nome: "ARM-08 Primavera do Leste/MT", tipologia: "Armazém graneleiro", cidade: "Primavera do Leste", uf: "MT", ano: 2023, comprimento: 125, largura: 40, altura: 14, area: 5000, capacidade: 62000, fundacao: "Estaca hélice contínua", modelo: "A" },
  { id: "silo-01", nome: "SILO-01 Sinop/MT", tipologia: "Silo metálico", cidade: "Sinop", uf: "MT", ano: 2022, comprimento: null, largura: null, altura: 24, area: 700, capacidade: 12000, fundacao: "Estaca hélice contínua", modelo: "A", semItens: ["telha", "piso", "forma"] },
  { id: "silo-02", nome: "SILO-02 Jataí/GO", tipologia: "Silo metálico", cidade: "Jataí", uf: "GO", ano: 2021, comprimento: null, largura: null, altura: 20, area: 520, capacidade: 9000, fundacao: "Estaca pré-moldada", modelo: "B", semItens: ["telha", "piso"] },
];

/** Variação determinística entre obras (0,88 a 1,12), para o acervo não ser idêntico. */
function variacao(semente: string): number {
  let h = 2166136261;
  for (let i = 0; i < semente.length; i++) {
    h ^= semente.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 0.88 + ((h >>> 0) % 2401) / 10000;
}

function arredondar(v: number, casas: number) {
  const f = 10 ** casas;
  return Math.round(v * f) / f;
}

function montarItens(b: Base): ItemPlanilha[] {
  const arquivo = `${b.id.toUpperCase()}_orcamento_rev0${(b.ano % 3) + 1}.xlsx`;
  const aba = b.modelo === "A" ? "Quantitativos" : "QUANT";
  // Área usada só para gerar o acervo fictício; a obra pode não ter a área identificada.
  const areaBase = b.area ?? (b.comprimento ?? 0) * (b.largura ?? 0);
  const itens: ItemPlanilha[] = [];
  let linha = b.modelo === "A" ? 8 : 12;

  for (const ins of INSUMOS) {
    if (b.semItens?.includes(ins.chave)) continue;
    if (ins.chave === "estaca-helice" && b.fundacao !== "Estaca hélice contínua") continue;
    if (ins.chave === "estaca-pre" && b.fundacao !== "Estaca pré-moldada") continue;
    const desc = b.modelo === "A" ? ins.A : ins.B;
    const fator = b.modelo === "B" ? ins.B.fator : 1;
    const qtdBase = ins.taxa * areaBase * variacao(`${b.id}:${ins.chave}`);
    const custoBase = arredondar(ins.custo * (FATOR_ANO[b.ano] ?? 1), 2);
    itens.push({
      id: `${b.id}-${linha}`,
      descricao: desc.descricao,
      unidade: desc.unidade,
      quantidade: arredondar(qtdBase / fator, fator > 1 ? 3 : ins.casas),
      custoUnitario: b.semCusto?.includes(ins.chave) ? null : arredondar(custoBase * fator, 2),
      origem: { obra: b.nome, arquivo, aba, linha },
    });
    linha += 1;
  }
  return itens;
}

export const ACERVO: Obra[] = BASES.map((b) => ({
  id: b.id,
  nome: b.nome,
  tipologia: b.tipologia,
  cidade: b.cidade,
  uf: b.uf,
  ano: b.ano,
  comprimento: b.comprimento,
  largura: b.largura,
  altura: b.altura,
  area: b.area,
  capacidade: b.capacidade,
  fundacao: b.fundacao,
  arquivo: `${b.id.toUpperCase()}_orcamento_rev0${(b.ano % 3) + 1}.xlsx`,
  itens: montarItens(b),
}));
