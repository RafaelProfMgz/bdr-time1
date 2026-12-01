import ExcelJS from "exceljs";
import { ABA_IMPORTACAO, CABECALHO, type Linha } from "../domain/exportacao";

const LARGURAS = [16, 10, 30, 36, 10, 24, 20, 40];

/** Toda célula é texto: o valor mantém a escala do campo e nada vira fórmula ou data. */
export async function gerarXlsx(linhas: readonly Linha[]): Promise<Buffer> {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet(ABA_IMPORTACAO, { views: [{ state: "frozen", ySplit: 1 }] });
  aba.columns = CABECALHO.map((header, i) => ({ header, key: `c${i}`, width: LARGURAS[i], style: { numFmt: "@" } }));
  aba.getRow(1).font = { bold: true };
  for (const linha of linhas) aba.addRow(linha.map((valor) => valor));
  aba.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: CABECALHO.length } };
  return Buffer.from(await livro.xlsx.writeBuffer());
}
