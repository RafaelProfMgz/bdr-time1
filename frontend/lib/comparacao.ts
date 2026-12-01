import { normalizar } from "@/lib/historico";
import type { Obra } from "@/lib/tipos";

export const MINIMO_COMPARACAO = 2;
export const MAXIMO_COMPARACAO = 4;

export type SituacaoDoCampo = "iguais" | "diferem" | "incompleto" | "ausente";

/** Lê `ids=1,2,3` da URL: só inteiros positivos, sem repetição, no máximo 4. */
export function lerIds(texto: string | null): string[] {
  const ids = (texto ?? "").split(",").map((p) => p.trim()).filter((p) => /^[1-9]\d*$/.test(p));
  return [...new Set(ids)].slice(0, MAXIMO_COMPARACAO);
}

/** Nulo é ausência (nunca zero): só os valores conhecidos entram na comparação. */
export function situacaoDoCampo(valores: (string | number | null)[]): SituacaoDoCampo {
  const conhecidos = valores.filter((v): v is string | number => v !== null);
  if (conhecidos.length === 0) return "ausente";
  if (new Set(conhecidos).size > 1) return "diferem";
  return conhecidos.length < valores.length ? "incompleto" : "iguais";
}

/** Diferença percentual de `valor` em relação a `base`; nula se a base falta ou é zero. */
export function diferencaPct(valor: number | null, base: number | null): number | null {
  if (valor === null || base === null || base === 0) return null;
  return ((valor - base) / Math.abs(base)) * 100;
}

export type LinhaDeItem = {
  chave: string;
  descricao: string;
  unidade: string;
  /** Uma lista por obra, na ordem das colunas; vazia quando a obra não tem o item. */
  porObra: { quantidade: number; aba: string; linha: number }[][];
};

/** Junta os itens de planilha das obras pela descrição e unidade normalizadas. */
export function agruparItens(obras: Obra[]): LinhaDeItem[] {
  const linhas = new Map<string, LinhaDeItem>();
  obras.forEach((obra, coluna) => {
    for (const item of obra.itens) {
      const chave = `${normalizar(item.descricao.trim())}|${normalizar(item.unidade.trim())}`;
      let linha = linhas.get(chave);
      if (!linha) {
        linha = {
          chave,
          descricao: item.descricao.trim(),
          unidade: item.unidade,
          porObra: obras.map(() => []),
        };
        linhas.set(chave, linha);
      }
      linha.porObra[coluna].push({ quantidade: item.quantidade, aba: item.origem.aba, linha: item.origem.linha });
    }
  });
  const presentes = (l: LinhaDeItem) => l.porObra.filter((o) => o.length > 0).length;
  return [...linhas.values()].sort(
    (a, b) => presentes(b) - presentes(a) || a.descricao.localeCompare(b.descricao, "pt-BR", { numeric: true }),
  );
}

export function obrasComItem(linha: LinhaDeItem): number {
  return linha.porObra.filter((o) => o.length > 0).length;
}

/** Quantidades de uma linha diferem entre as obras que têm o item (cada obra com uma única linha). */
export function situacaoDoItem(linha: LinhaDeItem): SituacaoDoCampo {
  return situacaoDoCampo(
    linha.porObra.map((o) => (o.length === 0 ? null : o.length === 1 ? o[0].quantidade : o.map((q) => q.quantidade).join("+"))),
  );
}
