import ExcelJS from "exceljs";
import { lerCsv } from "../../domain/importacao/csv";
import {
  ArquivoRecusado, DESCOMPACTADO_MAXIMO, ENTRADAS_ZIP_MAXIMAS, formatoDoNome, MENSAGEM_ARQUIVO_GRANDE, recortar, TAMANHO_MAXIMO,
  type CelulaLida, type LinhaLida, type OpcoesLeitura, type Tabela,
} from "../../domain/importacao/planilha";
import { descompactar, empacotar, entradasDoZip, type FalhaZip } from "./zip";

const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const PLANILHA = /application\/vnd\.(openxmlformats-officedocument\.spreadsheetml|ms-excel)\.(sheet|template)(\.macroEnabled)?\.main\+xml/;
const FORMULA_MAX = 200;
const FOLHA = /xl\/worksheets\/sheet(\d+)[.]xml/;
const RELACOES_DA_FOLHA = /xl\/worksheets\/_rels\/sheet(\d+)[.]xml.rels/;
const CELULA_COM_VALOR = /<(?:\w+:)?(?:v|is|f)[\s>/]/;

export const ALERTA_MACROS = "O arquivo tem macros. Elas não foram executadas nem lidas: só os valores gravados nas células entram na prévia.";
export const ALERTA_VINCULOS = "O arquivo tem vínculos com outras planilhas. Os vínculos não foram atualizados: "
  + "valem os valores gravados no arquivo.";

interface Pacote {
  macros: boolean;
  vinculos: boolean;
  /** Conteúdo já descompactado e medido, pelo caminho que o ExcelJS usa (sem a barra inicial). */
  arquivos: Map<string, Buffer>;
}

interface Aba {
  nome: string;
  caminho: string;
  visivel: boolean;
}

function falhaDoZip(falha: FalhaZip, formato: "xlsx" | "xlsm"): ArquivoRecusado {
  if (falha === "excesso") return new ArquivoRecusado("Planilha grande demais depois de descompactada. Divida a planilha em arquivos menores.");
  if (falha === "metodo") {
    return new ArquivoRecusado(`A planilha .${formato} usa uma compressão não suportada. Abra no Excel e salve de novo como .${formato}.`);
  }
  if (falha === "tamanho_divergente") {
    return new ArquivoRecusado(`Não foi possível abrir a planilha .${formato}: o tamanho declarado de um arquivo interno não confere `
      + "com o conteúdo. O arquivo está corrompido ou foi adulterado.");
  }
  return new ArquivoRecusado(`Não foi possível abrir a planilha .${formato}: o arquivo está corrompido.`);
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
  if (entradas === "ilegivel" || entradas === "excesso") throw falhaDoZip(entradas, formato);
  if (entradas.reduce((soma, entrada) => soma + entrada.descomprimido, 0) > DESCOMPACTADO_MAXIMO) throw falhaDoZip("excesso", formato);
  const descompactados = descompactar(conteudo, entradas, DESCOMPACTADO_MAXIMO);
  if (typeof descompactados === "string") throw falhaDoZip(descompactados, formato);
  const arquivos = new Map([...descompactados].map(([nome, dados]) => [nome.replace(/^\//, ""), dados]));
  if (arquivos.size !== descompactados.size) throw falhaDoZip("ilegivel", formato);
  const xml = arquivos.get("[Content_Types].xml")?.toString("utf8");
  const principal = xml ? PLANILHA.exec(xml) : null;
  if (!principal) throw new ArquivoRecusado(`O arquivo não é uma planilha .${formato} do Excel.`);
  const nomes = entradas.map((entrada) => entrada.nome.toLowerCase());
  const macros = Boolean(principal[3]) || nomes.some((nome) =>
    nome.endsWith("vbaproject.bin") || nome.startsWith("xl/macrosheets/") || nome.startsWith("xl/activex/"));
  if (macros && formato === "xlsx") {
    throw new ArquivoRecusado("O arquivo .xlsx contém macros. Salve uma cópia como .xlsx sem macros ou envie o arquivo como .xlsm.");
  }
  return { macros, vinculos: nomes.some((nome) => nome.startsWith("xl/externallinks/")), arquivos };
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

function* linhasDaAba(aba: ExcelJS.Worksheet): Generator<LinhaLida> {
  for (let numero = 1; numero <= aba.rowCount; numero++) {
    const linha = aba.findRow(numero);
    if (!linha?.hasValues) continue;
    const celulas: (CelulaLida | null)[] = [];
    linha.eachCell({ includeEmpty: false }, (celula, coluna) => {
      while (celulas.length < coluna - 1) celulas.push(null);
      celulas[coluna - 1] = celula.type === ExcelJS.ValueType.Merge ? null : celulaDoExcel(celula.value);
    });
    yield { numero, celulas };
  }
}

function temDados(aba: ExcelJS.Worksheet) {
  for (const linha of linhasDaAba(aba)) if (linha.celulas.some((celula) => celula !== null)) return true;
  return false;
}

const escaparXml = (texto: string) => texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Aba substituta, sem o conteúdo original: guarda só o próprio caminho em A1 para ligar nome e arquivo. */
function abaSubstituta(caminho: string) {
  return Buffer.from("<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>"
    + `<row r="1"><c r="A1" t="inlineStr"><is><t>${escaparXml(caminho)}</t></is></c></row></sheetData></worksheet>`);
}

/**
 * Abre o livro a partir do conteúdo já medido, com todas as abas substituídas exceto `aberta`. O ExcelJS nunca
 * descompacta o arquivo enviado e só materializa a aba que será lida.
 */
async function abrir(pacote: Pacote, formato: "xlsx" | "xlsm", aberta?: string): Promise<ExcelJS.Workbook> {
  const numeroAberta = aberta === undefined ? undefined : FOLHA.exec(aberta)?.[1];
  const arquivos = new Map<string, Buffer>();
  for (const [caminho, dados] of pacote.arquivos) {
    if (FOLHA.test(caminho)) arquivos.set(caminho, caminho === aberta ? dados : abaSubstituta(caminho));
    else if (!RELACOES_DA_FOLHA.test(caminho) || RELACOES_DA_FOLHA.exec(caminho)?.[1] === numeroAberta) arquivos.set(caminho, dados);
  }
  const livro = new ExcelJS.Workbook();
  try {
    await livro.xlsx.load(empacotar(arquivos) as unknown as ArrayBuffer);
  } catch {
    throw new ArquivoRecusado(`Não foi possível abrir a planilha .${formato}: o arquivo está corrompido ou protegido.`);
  }
  return livro;
}

async function abasDoLivro(pacote: Pacote, formato: "xlsx" | "xlsm"): Promise<Aba[]> {
  const livro = await abrir(pacote, formato);
  return livro.worksheets.map((aba) => ({
    nome: aba.name,
    caminho: celulaDoExcel(aba.getCell(1, 1).value)?.texto ?? "",
    visivel: aba.state === "visible",
  }));
}

async function lerExcel(conteudo: Buffer, formato: "xlsx" | "xlsm", opcoes: OpcoesLeitura): Promise<Tabela> {
  const pacote = conferirPacote(conteudo, formato);
  const abas = await abasDoLivro(pacote, formato);
  if (opcoes.aba !== undefined && !abas.some((aba) => aba.nome === opcoes.aba)) {
    throw new ArquivoRecusado(`A aba "${opcoes.aba}" não existe nesta planilha.`);
  }
  const candidatas = opcoes.aba !== undefined
    ? abas.filter((aba) => aba.nome === opcoes.aba)
    : abas.filter((aba) => aba.visivel && CELULA_COM_VALOR.test(pacote.arquivos.get(aba.caminho)?.toString("utf8") ?? ""));
  let escolhida: ExcelJS.Worksheet | undefined;
  for (const aba of candidatas) {
    const folha = (await abrir(pacote, formato, aba.caminho)).getWorksheet(aba.nome);
    if (folha && (opcoes.aba !== undefined || temDados(folha))) {
      escolhida = folha;
      break;
    }
  }
  if (escolhida === undefined) throw new ArquivoRecusado("A planilha não tem nenhuma linha preenchida.");
  const alertas = [...(pacote.macros ? [ALERTA_MACROS] : []), ...(pacote.vinculos ? [ALERTA_VINCULOS] : [])];
  const aba = escolhida.name;
  return { formato, abas: abas.map((item) => item.nome), aba, separador: null, alertas, ...recortar(linhasDaAba(escolhida), opcoes, `A aba "${aba}"`) };
}

/** Lê o arquivo enviado (CSV, XLSX ou XLSM) sem executar macros, fórmulas ou vínculos. Recusa com `ArquivoRecusado`. */
export async function lerPlanilha(nome: string, conteudo: Buffer, opcoes: OpcoesLeitura = {}): Promise<Tabela> {
  const formato = formatoDoNome(nome);
  if (conteudo.length > TAMANHO_MAXIMO) throw new ArquivoRecusado(MENSAGEM_ARQUIVO_GRANDE);
  if (conteudo.length === 0) throw new ArquivoRecusado("O arquivo está vazio.");
  if (formato === "csv") return lerCsv(conteudo, opcoes);
  return lerExcel(conteudo, formato, opcoes);
}
