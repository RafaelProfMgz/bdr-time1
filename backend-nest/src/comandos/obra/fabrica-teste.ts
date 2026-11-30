import { deflateRawSync } from "node:zlib";

const TABELA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(dados: Buffer): number {
  let c = 0xffffffff;
  for (const b of dados) c = (TABELA_CRC[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Gera um ZIP em memória (para fixtures fictícias de XLSX e DOCX nos testes). */
export function criarZip(arquivos: Record<string, string>, comprimir = true): Buffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let deslocamento = 0;
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    const dados = Buffer.from(conteudo, "utf8");
    const comp = comprimir ? deflateRawSync(dados) : dados;
    const nomeBuf = Buffer.from(nome, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(comprimir ? 8 : 0, 8);
    local.writeUInt32LE(crc32(dados), 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeBuf.length, 26);
    locais.push(local, nomeBuf, comp);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(comprimir ? 8 : 0, 10);
    central.writeUInt32LE(crc32(dados), 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(nomeBuf.length, 28);
    central.writeUInt32LE(deslocamento, 42);
    centrais.push(central, nomeBuf);
    deslocamento += local.length + nomeBuf.length + comp.length;
  }
  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(Object.keys(arquivos).length, 8);
  fim.writeUInt16LE(Object.keys(arquivos).length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(deslocamento, 16);
  return Buffer.concat([...locais, diretorio, fim]);
}

export type CelulaTeste = string | number | boolean | null | { data: number };

function referencia(coluna: number, linha: number): string {
  return `${String.fromCharCode(65 + coluna)}${linha}`;
}

function escapar(texto: string): string {
  return texto.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** XLSX mínimo: cada aba é uma lista de linhas (índice = número da linha - 1; `null` = linha vazia). */
export function criarXlsx(abas: Record<string, (CelulaTeste[] | null)[]>): Buffer {
  const textos: string[] = [];
  const indiceTexto = (t: string) => {
    const i = textos.indexOf(t);
    if (i >= 0) return i;
    textos.push(t);
    return textos.length - 1;
  };
  const nomes = Object.keys(abas);
  const arquivos: Record<string, string> = {
    "[Content_Types].xml": "<Types/>",
    "xl/workbook.xml": `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nomes
      .map((n, i) => `<sheet name="${escapar(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships>${nomes
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join("")}<Relationship Id="rId90" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId91" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
  };
  nomes.forEach((nome, i) => {
    const linhas = (abas[nome] as (CelulaTeste[] | null)[])
      .map((linha, n) => {
        if (!linha) return "";
        const celulas = linha
          .map((v, c) => {
            const ref = referencia(c, n + 1);
            if (v === null) return `<c r="${ref}"/>`;
            if (typeof v === "string") return `<c r="${ref}" t="s"><v>${indiceTexto(v)}</v></c>`;
            if (typeof v === "boolean") return `<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`;
            if (typeof v === "object") return `<c r="${ref}" s="1"><v>${v.data}</v></c>`;
            return `<c r="${ref}"><v>${v}</v></c>`;
          })
          .join("");
        return `<row r="${n + 1}">${celulas}</row>`;
      })
      .join("");
    arquivos[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${linhas}</sheetData></worksheet>`;
  });
  arquivos["xl/sharedStrings.xml"] = `<sst>${textos.map((t) => `<si><t>${escapar(t)}</t></si>`).join("")}</sst>`;
  return criarZip(arquivos);
}

/** DOCX mínimo com parágrafos e uma tabela opcional. */
export function criarDocx(paragrafos: string[], tabela?: string[][]): Buffer {
  const p = paragrafos.map((t) => `<w:p><w:r><w:t>${escapar(t)}</w:t></w:r></w:p>`).join("");
  const t = tabela
    ? `<w:tbl>${tabela.map((l) => `<w:tr>${l.map((c) => `<w:tc><w:p><w:r><w:t>${escapar(c)}</w:t></w:r></w:p></w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`
    : "";
  return criarZip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p}${t}</w:body></w:document>`,
    "docProps/core.xml": `<cp:coreProperties xmlns:cp="a" xmlns:dc="b"><dc:title>Memorial fictício</dc:title></cp:coreProperties>`,
  });
}
