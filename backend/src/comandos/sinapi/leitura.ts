import ExcelJS from "exceljs";
import { LayoutInesperado } from "./erros";

export type ValorCelula = string | number | boolean | Date | null;

/** Valor calculado da célula e, quando há, o texto da fórmula (o código da composição vem dela). */
export interface CelulaSinapi {
  valor: ValorCelula;
  formula: string | null;
}

/** `celulas[0]` é a coluna A. */
export interface LinhaSinapi {
  n: number;
  celulas: CelulaSinapi[];
}

export const VAZIA: CelulaSinapi = { valor: null, formula: null };

function valorDe(bruto: unknown): ValorCelula {
  if (bruto === null || bruto === undefined) return null;
  if (typeof bruto === "string" || typeof bruto === "number" || typeof bruto === "boolean" || bruto instanceof Date) return bruto;
  if (typeof bruto !== "object") return null;
  const objeto = bruto as Record<string, unknown>;
  if (Array.isArray(objeto.richText)) return (objeto.richText as { text?: string }[]).map((p) => p.text ?? "").join("");
  if (typeof objeto.error === "string") return objeto.error;
  if ("formula" in objeto || "sharedFormula" in objeto) return valorDe(objeto.result);
  if ("text" in objeto) return valorDe(objeto.text);
  return null;
}

function celulaDe(celula: ExcelJS.Cell): CelulaSinapi {
  // Célula mesclada que não é a de origem fica vazia, como na planilha (a sigla da UF ocupa duas colunas).
  if (celula.type === ExcelJS.ValueType.Merge) return VAZIA;
  const bruto = celula.value as unknown;
  const formula = bruto !== null && typeof bruto === "object" && typeof (bruto as { formula?: unknown }).formula === "string"
    ? (bruto as { formula: string }).formula
    : null;
  return { valor: valorDe(bruto), formula };
}

/** Comparação de nome de aba sem acento e sem caixa (`Analítico` = `Analitico`). */
export function nomeDeAba(nome: string): string {
  return nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

/**
 * Lê as abas pedidas com os valores calculados (cache das fórmulas) e o texto das fórmulas. A chave do mapa é o
 * nome pedido; aba ausente fica fora do mapa. O leitor em fluxo do exceljs não serve: ele para antes de ler as
 * strings compartilhadas quando as abas vêm antes delas no ZIP, como no arquivo do Excel.
 */
export async function lerAbasSinapi(caminho: string, abas: readonly string[]): Promise<Map<string, LinhaSinapi[]>> {
  const pedidas = new Map(abas.map((aba) => [nomeDeAba(aba), aba]));
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.readFile(caminho);
  const lidas = new Map<string, LinhaSinapi[]>();
  for (const aba of livro.worksheets) {
    const nome = pedidas.get(nomeDeAba(aba.name));
    if (nome === undefined) continue;
    if (lidas.has(nome)) throw new LayoutInesperado(`mais de uma aba ${nome} na planilha`);
    const linhas: LinhaSinapi[] = [];
    aba.eachRow({ includeEmpty: false }, (linha, n) => {
      const celulas: CelulaSinapi[] = [];
      linha.eachCell({ includeEmpty: false }, (celula, coluna) => {
        while (celulas.length < coluna - 1) celulas.push(VAZIA);
        celulas[coluna - 1] = celulaDe(celula);
      });
      linhas.push({ n, celulas });
    });
    lidas.set(nome, linhas);
  }
  return lidas;
}
