/**
 * Contrato de rotas do app (DESIGN.md, "Rotas e painéis").
 *
 * Importado por next.config.ts: não use aliases (`@/`) nem módulos de runtime aqui.
 */

export type RedirecionamentoLegado = {
  source: string;
  destination: string;
  /** Casa só quando a query tem estes parâmetros; cada um vira `:nome` no destino. */
  consulta?: string[];
  /** Vira true no mesmo commit que remove a página antiga. Antes disso a rota antiga continua servindo. */
  ativo: boolean;
};

/**
 * Ordem importa: o primeiro que casar vence. Rotas estáticas (`/obras/comparar`,
 * `/fornecedores/importar`) ficam antes de `/:id`. A query original é repassada ao destino pelo Next.
 */
export const REDIRECTS_LEGADOS: RedirecionamentoLegado[] = [
  { source: "/obras/comparar", consulta: ["ids"], destination: "/obras?comparar=:ids", ativo: false },
  { source: "/obras/comparar", destination: "/obras", ativo: false },
  { source: "/obras/:id", destination: "/obras?id=:id", ativo: false },
  { source: "/armazens", destination: "/obras?aba=armazens", ativo: false },
  { source: "/armazens/:id", destination: "/obras?aba=armazens&id=:id", ativo: false },
  { source: "/acervo", destination: "/obras", ativo: false },
  { source: "/fornecedores/importar", destination: "/fornecedores?importar=1", ativo: false },
  { source: "/fornecedores/:id", destination: "/fornecedores?id=:id", ativo: false },
  { source: "/precos/importar", destination: "/precos?importar=1", ativo: false },
  { source: "/empresa", destination: "/dashboard?config=empresa", ativo: false },
  { source: "/conta", destination: "/dashboard?config=conta", ativo: false },
  { source: "/painel", destination: "/dashboard?aba=qualidade", ativo: false },
  { source: "/revisao/aba", destination: "/revisao", ativo: false },
];

type RegraNext = {
  source: string;
  destination: string;
  permanent: true;
  has?: { type: "query"; key: string; value: string }[];
};

/** Regras no formato de `redirects()` do Next, só as ativas. */
export function redirectsAtivos(): RegraNext[] {
  return REDIRECTS_LEGADOS.filter((r) => r.ativo).map(({ source, destination, consulta }) => ({
    source,
    destination,
    permanent: true,
    ...(consulta ? { has: consulta.map((key) => ({ type: "query" as const, key, value: `(?<${key}>.+)` })) } : {}),
  }));
}

/** Parâmetros de URL que abrem painéis e diálogos. */
export const PARAMETROS = {
  aba: "aba",
  id: "id",
  comparar: "comparar",
  importar: "importar",
  config: "config",
  documento: "documento",
} as const;

export type SecaoConfiguracoes = "empresa" | "conta";

/** Construtores de href: telas novas usam estes em vez de montar string. */
export const rotas = {
  inicio: (aba?: "comercial" | "qualidade") => (aba ? `/dashboard?aba=${aba}` : "/dashboard"),
  projetar: () => "/projetar",
  historicos: () => "/historicos",
  historico: (id: string | number) => `/historicos/${encodeURIComponent(String(id))}`,
  obras: (o: { aba?: "obras" | "armazens"; id?: string | number; comparar?: (string | number)[] } = {}) =>
    comQuery("/obras", { aba: o.aba, id: o.id, comparar: o.comparar?.join(",") }),
  fornecedores: (o: { id?: string | number; importar?: boolean } = {}) =>
    comQuery("/fornecedores", { id: o.id, importar: o.importar ? "1" : undefined }),
  precos: (o: { importar?: boolean } = {}) => comQuery("/precos", { importar: o.importar ? "1" : undefined }),
  revisao: (o: { documento?: string | number; aba?: string } = {}) =>
    comQuery("/revisao", { documento: o.documento, aba: o.aba }),
  configuracoes: (secao: SecaoConfiguracoes) => `?config=${secao}`,
};

function comQuery(base: string, valores: Record<string, string | number | undefined>) {
  const p = new URLSearchParams();
  for (const [chave, valor] of Object.entries(valores)) if (valor !== undefined && valor !== "") p.set(chave, String(valor));
  const texto = p.toString().replace(/%2C/g, ",");
  return texto ? `${base}?${texto}` : base;
}
