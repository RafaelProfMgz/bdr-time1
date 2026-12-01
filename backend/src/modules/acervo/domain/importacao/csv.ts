import { ArquivoRecusado, recortar, type CelulaLida, type LinhaLida, type OpcoesLeitura, type Separador, type Tabela } from "./planilha";

const MENSAGEM_CODIFICACAO = "O CSV não está em UTF-8. No Excel, use \"Salvar como\" > \"CSV UTF-8 (delimitado por vírgulas)\"; "
  + "no LibreOffice, marque o conjunto de caracteres \"Unicode (UTF-8)\" ao salvar.";

/** Texto do CSV em UTF-8, com ou sem BOM. Outras codificações são recusadas com a orientação de conversão. */
export function decodificarCsv(conteudo: Uint8Array): string {
  if ((conteudo[0] === 0xff && conteudo[1] === 0xfe) || (conteudo[0] === 0xfe && conteudo[1] === 0xff)) {
    throw new ArquivoRecusado(MENSAGEM_CODIFICACAO);
  }
  if (conteudo[0] === 0x50 && conteudo[1] === 0x4b) {
    throw new ArquivoRecusado("O arquivo tem extensão .csv, mas é uma planilha do Excel. Envie com a extensão .xlsx.");
  }
  let texto: string;
  try {
    texto = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(conteudo);
  } catch {
    throw new ArquivoRecusado(MENSAGEM_CODIFICACAO);
  }
  if (texto.includes("\u0000")) throw new ArquivoRecusado("O arquivo não é um CSV de texto.");
  return texto;
}

/** Registros do CSV (RFC 4180: aspas, aspas duplicadas e quebra de linha dentro de aspas). */
export function* registrosCsv(texto: string, separador: Separador): Generator<string[]> {
  let campo = "";
  let registro: string[] = [];
  let aspas = false;
  let i = 0;
  while (i < texto.length) {
    const c = texto[i];
    if (aspas) {
      if (c === "\"") {
        if (texto[i + 1] === "\"") {
          campo += "\"";
          i += 2;
          continue;
        }
        aspas = false;
      } else {
        campo += c;
      }
      i += 1;
      continue;
    }
    if (c === "\"" && campo === "") {
      aspas = true;
    } else if (c === separador) {
      registro.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      registro.push(campo);
      yield registro;
      registro = [];
      campo = "";
      if (c === "\r" && texto[i + 1] === "\n") i += 1;
    } else {
      campo += c;
    }
    i += 1;
  }
  if (aspas) throw new ArquivoRecusado("O CSV tem aspas sem fechamento. Confira o arquivo.");
  if (campo !== "" || registro.length > 0) {
    registro.push(campo);
    yield registro;
  }
}

/** Separador mais frequente na primeira linha, fora de aspas; empate fica com a vírgula. */
export function detectarSeparador(texto: string): Separador {
  let virgulas = 0;
  let pontoEVirgulas = 0;
  let aspas = false;
  for (const c of texto) {
    if (c === "\"") aspas = !aspas;
    else if (!aspas && (c === "\n" || c === "\r") && (virgulas || pontoEVirgulas)) break;
    else if (!aspas && c === ",") virgulas += 1;
    else if (!aspas && c === ";") pontoEVirgulas += 1;
  }
  return pontoEVirgulas > virgulas ? ";" : ",";
}

export function lerCsv(conteudo: Uint8Array, opcoes: OpcoesLeitura): Tabela {
  const texto = decodificarCsv(conteudo);
  const separador = opcoes.separador ?? detectarSeparador(texto);
  function* linhas(): Generator<LinhaLida> {
    let numero = 0;
    for (const registro of registrosCsv(texto, separador)) {
      numero += 1;
      yield {
        numero,
        celulas: registro.map((valor): CelulaLida | null => valor.trim() === "" ? null : { tipo: "texto", texto: valor }),
      };
    }
  }
  return { formato: "csv", abas: [], aba: null, separador, alertas: [], ...recortar(linhas(), opcoes, "O CSV") };
}
