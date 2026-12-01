import { crc32, deflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import { descompactar, entradasDoZip } from "./zip";

/** Planilhas sintéticas para os testes da importação. Nenhum dado real. */
export type Celulas = (string | number | boolean | Date | null | { formula: string; result?: unknown })[];

export async function xlsx(abas: Record<string, Celulas[]>, ocultas: string[] = []): Promise<Buffer> {
  const livro = new ExcelJS.Workbook();
  for (const [nome, linhas] of Object.entries(abas)) {
    const aba = livro.addWorksheet(nome, { state: ocultas.includes(nome) ? "hidden" : "visible" });
    linhas.forEach((linha, i) => linha.forEach((valor, j) => {
      if (valor !== null) aba.getCell(i + 1, j + 1).value = valor as ExcelJS.CellValue;
    }));
  }
  return Buffer.from(await livro.xlsx.writeBuffer());
}

interface Arquivo {
  nome: string;
  dados: Buffer;
  /** Tamanho descompactado declarado no diretório central, para simular um zip que mente. */
  declarado?: number;
}

export function zip(arquivos: Arquivo[]): Buffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let deslocamento = 0;
  for (const { nome, dados, declarado } of arquivos) {
    const nomeBytes = Buffer.from(nome, "utf8");
    const comprimido = deflateRawSync(dados);
    const crc = crc32(dados);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(declarado ?? dados.length, 24);
    central.writeUInt16LE(nomeBytes.length, 28);
    central.writeUInt32LE(deslocamento, 42);
    locais.push(local, nomeBytes, comprimido);
    centrais.push(central, nomeBytes);
    deslocamento += 30 + nomeBytes.length + comprimido.length;
  }
  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(arquivos.length, 8);
  fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(deslocamento, 16);
  return Buffer.concat([...locais, diretorio, fim]);
}

/** Reempacota o .xlsx: troca o conteúdo de entradas e acrescenta outras (macros, vínculos). */
export function reempacotar(original: Buffer, mudar: (nome: string, dados: Buffer) => Buffer, extras: Arquivo[] = []): Buffer {
  const entradas = entradasDoZip(original, 10000);
  const arquivos = typeof entradas === "string" ? entradas : descompactar(original, entradas, 50 * 1024 * 1024);
  if (typeof arquivos === "string") throw new Error("zip de teste ilegível");
  return zip([...[...arquivos].map(([nome, dados]) => ({ nome, dados: mudar(nome, dados) })), ...extras]);
}

/** Transforma o .xlsx em .xlsm com um projeto VBA (bytes sintéticos, nunca executados). */
export function comMacros(original: Buffer): Buffer {
  return reempacotar(original, (nome, dados) => nome === "[Content_Types].xml"
    ? Buffer.from(dados.toString("utf8").replace(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
      "application/vnd.ms-excel.sheet.macroEnabled.main+xml",
    ).replace("</Types>", "<Default Extension=\"bin\" ContentType=\"application/vnd.ms-office.vbaProject\"/></Types>"))
    : dados, [{ nome: "xl/vbaProject.bin", dados: Buffer.from("Attribute VB_Name = \"Modulo\"\nSub Auto_Open()\nEnd Sub\n") }]);
}
