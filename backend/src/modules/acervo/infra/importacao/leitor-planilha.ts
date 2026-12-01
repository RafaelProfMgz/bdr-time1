import ExcelJS from "exceljs";
import { lerCsv } from "../../domain/importacao/csv";
import {
  ArquivoRecusado, DESCOMPACTADO_MAXIMO, ENTRADAS_ZIP_MAXIMAS, formatoDoNome, MENSAGEM_ARQUIVO_GRANDE, recortar, TAMANHO_MAXIMO,
  type CelulaLida, type LinhaLida, type OpcoesLeitura, type Tabela,
} from "../../domain/importacao/planilha";
import { entradasDoZip, lerEntrada } from "./zip";

const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const PLANILHA = /application\/vnd\.(openxmlformats-officedocument\.spreadsheetml|ms-excel)\.(sheet|template)(\.macroEnabled)?\.main\+xml/;
const FORMULA_MAX = 200;

export const ALERTA_MACROS = "O arquivo tem macros. Elas não foram executadas nem lidas: só os valores gravados nas células entram na prévia.";
export const ALERTA_VINCULOS = "O arquivo tem vínculos com outras planilhas. Os vínculos não foram atualizados: "
  + "valem os valores gravados no arquivo.";

interface Pacote {
  macros: boolean;
  vinculos: boolean;
}

/** Confere o tipo real do Excel antes de abrir: zip legível, tamanho descompactado, conteúdo de planilha e macros. */
function conferirPacote(conteudo: Buffer, formato: "xlsx" | "xlsm"): Pacote {
  if (conteudo.subarray(0, 8).equals(OLE)) {
    throw new ArquivoRecusado("O arquivo está protegido por senha ou no formato .xls antigo. Abra no Excel e salve como .xlsx sem senha.");
  }
  if (conteudo.length < 4 || conteudo.readUInt32LE(0) !== 0x04034b50) {
    throw new ArquivoRecusado(`O arquivo não é uma planilha .${formato} válida: está corrompido ou tem a extensão trocada.`);
  }
  const entradas = entradasDoZip(conteudo, ENTRADAS_ZIP_MAXIMAS);
  if (entradas === "ilegivel") throw new ArquivoRecusado(`Não foi possível abrir a planilha .${formato}: o arquivo está corrompido.`);
  const total = entradas === "excesso" ? Infinity : entradas.reduce((soma, entrada) => soma + entrada.descomprimido, 0);
  if (entradas === "excesso" || total > DESCOMPACTADO_MAXIMO) {
    throw new ArquivoRecusado("Planilha grande demais depois de descompactada. Divida a planilha em arquivos menores.");
  }
  const tipos = entradas.find((entrada) => entrada.nome === "[Content_Types].xml");
  const xml = tipos && lerEntrada(conteudo, tipos, 1024 * 1024)?.toString("utf8");
  const principal = xml ? PLANILHA.exec(xml) : null;
  if (!principal) throw new ArquivoRecusado(`O arquivo não é uma planilha .${formato} do Excel.`);
  const nomes = entradas.map((entrada) => entrada.nome.toLowerCase());
  const macros = Boolean(principal[3]) || nomes.some((nome) =>
    nome.endsWith("vbaproject.bin") || nome.startsWith("xl/macrosheets/") || nome.startsWith("xl/activex/"));
  if (macros && formato === "xlsx") {
    throw new ArquivoRecusado("O arquivo .xlsx contém macros. Salve uma cópia como .xlsx sem macros ou envie o arquivo como .xlsm.");
  }
  return { macros, vinculos: nomes.some((nome) => nome.startsWith("xl/externallinks/")) };
}

function textoDoNumero(numero: number) {
  return Number.isInteger(numero) && Math.abs(numero) < 1e21 ? numero.toFixed(0) : String(numero);
}

function textoDaData(data: Date) {
  const iso = data.toISOString();
  return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 19);
}

export function celulaDoExcel(valor: ExcelJS.CellValue): CelulaLida | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string") return valor.trim() === "" ? null : { tipo: "texto", texto: valor };
  if (typeof valor === "number") return Number.isFinite(valor) ? { tipo: "numero", texto: textoDoNumero(valor), numero: valor } : null;
  if (typeof valor === "boolean") return { tipo: "booleano", texto: valor ? "VERDADEIRO" : "FALSO", valor };
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : { tipo: "data", texto: textoDaData(valor) };
  const objeto = valor as unknown as Record<string, unknown>;
  if (Array.isArray(objeto.richText)) {
    return celulaDoExcel((objeto.richText as { text?: string }[]).map((parte) => parte.text ?? "").join(""));
  }
  if (typeof objeto.error === "string") return { tipo: "erro", texto: objeto.error };
  if ("formula" in objeto || "sharedFormula" in objeto) {
    if (objeto.result === undefined || objeto.result === null) {
      const formula = String(objeto.formula ?? objeto.sharedFormula ?? "");
      return { tipo: "formula_sem_valor", texto: `=${formula}`.slice(0, FORMULA_MAX) };
    }
    return celulaDoExcel(objeto.result as ExcelJS.CellValue);
  }
  if ("text" in objeto) return celulaDoExcel(objeto.text as ExcelJS.CellValue);
  return null;
}

function linhasDaAba(aba: ExcelJS.Worksheet): LinhaLida[] {
  const linhas: LinhaLida[] = [];
  aba.eachRow({ includeEmpty: false }, (linha, numero) => {
    const celulas: (CelulaLida | null)[] = [];
    linha.eachCell({ includeEmpty: false }, (celula, coluna) => {
      while (celulas.length < coluna - 1) celulas.push(null);
      celulas[coluna - 1] = celula.type === ExcelJS.ValueType.Merge ? null : celulaDoExcel(celula.value);
    });
    linhas.push({ numero, celulas });
  });
  return linhas;
}

async function lerExcel(conteudo: Buffer, formato: "xlsx" | "xlsm", opcoes: OpcoesLeitura): Promise<Tabela> {
  const pacote = conferirPacote(conteudo, formato);
  const livro = new ExcelJS.Workbook();
  try {
    await livro.xlsx.load(conteudo as unknown as ArrayBuffer);
  } catch {
    throw new ArquivoRecusado(`Não foi possível abrir a planilha .${formato}: o arquivo está corrompido ou protegido.`);
  }
  const abas = livro.worksheets.map((aba) => aba.name);
  const lidas = new Map(livro.worksheets.map((aba) => [aba.name, linhasDaAba(aba)]));
  let aba = opcoes.aba;
  if (aba !== undefined && !lidas.has(aba)) throw new ArquivoRecusado(`A aba "${aba}" não existe nesta planilha.`);
  aba ??= abas.find((nome) => lidas.get(nome)!.some((linha) => linha.celulas.some((celula) => celula !== null)));
  if (aba === undefined) throw new ArquivoRecusado("A planilha não tem nenhuma linha preenchida.");
  const alertas = [...(pacote.macros ? [ALERTA_MACROS] : []), ...(pacote.vinculos ? [ALERTA_VINCULOS] : [])];
  return { formato, abas, aba, separador: null, alertas, ...recortar(lidas.get(aba)!, opcoes, `A aba "${aba}"`) };
}

/** Lê o arquivo enviado (CSV, XLSX ou XLSM) sem executar macros, fórmulas ou vínculos. Recusa com `ArquivoRecusado`. */
export async function lerPlanilha(nome: string, conteudo: Buffer, opcoes: OpcoesLeitura = {}): Promise<Tabela> {
  const formato = formatoDoNome(nome);
  if (conteudo.length > TAMANHO_MAXIMO) throw new ArquivoRecusado(MENSAGEM_ARQUIVO_GRANDE);
  if (conteudo.length === 0) throw new ArquivoRecusado("O arquivo está vazio.");
  if (formato === "csv") return lerCsv(conteudo, opcoes);
  return lerExcel(conteudo, formato, opcoes);
}
