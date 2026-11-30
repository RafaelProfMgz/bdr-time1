import ExcelJS from "exceljs";
import { MAX_COLUNAS, type Celula, type Linha } from "./celulas";

export const LINHAS_VAZIAS_MAX = 500;

export class FormatoNaoSuportado extends Error {
  constructor(extensao: string) {
    super(`${extensao} não é lido pelo NestJS: converta o arquivo para .xlsx`);
    this.name = "FormatoNaoSuportado";
  }
}

function converter(valor: unknown): Celula {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string" || typeof valor === "number" || typeof valor === "boolean") return valor;
  if (valor instanceof Date) return valor;
  if (typeof valor !== "object") return null;
  const objeto = valor as Record<string, unknown>;
  if (Array.isArray(objeto.richText)) {
    return (objeto.richText as { text?: string }[]).map((parte) => parte.text ?? "").join("");
  }
  if (typeof objeto.error === "string") return objeto.error;
  if ("formula" in objeto || "sharedFormula" in objeto) return converter(objeto.result); // valor calculado, não a fórmula
  if ("text" in objeto) return converter(objeto.text);
  return null;
}

function vazia(valor: Celula): boolean {
  return valor === null || valor === "";
}

/** Todas as abas com as linhas não vazias, lendo os valores calculados (cache das fórmulas). */
export async function lerAbas(caminho: string, extensao: string): Promise<Map<string, Linha[]>> {
  if (extensao === ".xlsb") throw new FormatoNaoSuportado(extensao);
  const livro = new ExcelJS.Workbook();
  await livro.xlsx.readFile(caminho);
  const abas = new Map<string, Linha[]>();
  for (const aba of livro.worksheets) {
    const linhas: Linha[] = [];
    let vazias = 0;
    let ultima = 0;
    let parar = false;
    aba.eachRow({ includeEmpty: false }, (linha, n) => {
      if (parar) return;
      vazias += n - ultima - 1; // linhas ausentes entre a anterior e esta contam como vazias
      ultima = n;
      if (vazias >= LINHAS_VAZIAS_MAX) {
        parar = true;
        return;
      }
      const valores: Celula[] = [];
      linha.eachCell({ includeEmpty: false }, (celula, coluna) => {
        if (coluna > MAX_COLUNAS) return;
        while (valores.length < coluna - 1) valores.push(null);
        // Célula mesclada que não é a de origem fica vazia, como na planilha.
        valores[coluna - 1] = celula.type === ExcelJS.ValueType.Merge ? null : converter(celula.value);
      });
      if (valores.some((valor) => !vazia(valor))) {
        linhas.push({ n, valores });
        vazias = 0;
      } else {
        vazias += 1;
        if (vazias >= LINHAS_VAZIAS_MAX) parar = true;
      }
    });
    abas.set(aba.name, linhas);
  }
  return abas;
}
