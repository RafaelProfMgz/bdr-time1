import type { Linha, Valor } from "./planilha";
import { arvore, descendentes, eventos } from "./xml";
import { Zip } from "./zip";

const COLUNAS_MAX = 40;
const LINHAS_VAZIAS_MAX = 1000;

interface Pasta {
  zip: Zip;
  abas: { nome: string; caminho: string }[];
  textos: string[];
  datas: Set<number>;
  epoca1904: boolean;
}

class FimDaAba extends Error {}

function resolver(base: string, alvo: string): string {
  if (alvo.startsWith("/")) return alvo.slice(1);
  const partes = base.split("/").slice(0, -1);
  for (const p of alvo.split("/")) {
    if (p === "..") partes.pop();
    else if (p && p !== ".") partes.push(p);
  }
  return partes.join("/");
}

function texto(zip: Zip, nome: string): string {
  return zip.ler(nome).toString("utf8").replace(/^\ufeff/, "");
}

function relacionamentos(zip: Zip, base: string): Map<string, { alvo: string; tipo: string }> {
  const corte = base.lastIndexOf("/") + 1;
  const nome = `${base.slice(0, corte)}_rels/${base.slice(corte)}.rels`;
  const mapa = new Map<string, { alvo: string; tipo: string }>();
  if (!zip.tem(nome)) return mapa;
  for (const ev of eventos(texto(zip, nome))) {
    if (ev.tipo === "abre" && ev.nome === "Relationship" && ev.atributos.Id && ev.atributos.Target) {
      mapa.set(ev.atributos.Id, { alvo: resolver(base, ev.atributos.Target), tipo: ev.atributos.Type ?? "" });
    }
  }
  return mapa;
}

function textosCompartilhados(zip: Zip, caminho: string): string[] {
  const textos: string[] = [];
  let atual: string | null = null;
  let fonetico = 0;
  let dentroDeT = false;
  for (const ev of eventos(texto(zip, caminho))) {
    if (ev.tipo === "abre") {
      if (ev.nome === "si") atual = "";
      else if (ev.nome === "rPh") fonetico++;
      else if (ev.nome === "t") dentroDeT = true;
    } else if (ev.tipo === "fecha") {
      if (ev.nome === "si") {
        textos.push(atual ?? "");
        atual = null;
      } else if (ev.nome === "rPh") fonetico--;
      else if (ev.nome === "t") dentroDeT = false;
    } else if (atual !== null && dentroDeT && !fonetico) atual += ev.texto;
  }
  return textos;
}

const FORMATOS_DATA_EMBUTIDOS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function formatoDeData(formato: string): boolean {
  const primeiro = (formato.split(";")[0] as string).replace(/"[^"]*"|\[[^\]]*\]/g, "");
  return /[^\\][dmhysDMHYS]/.test(primeiro);
}

function estilosDeData(zip: Zip, caminho: string | undefined): Set<number> {
  const datas = new Set<number>();
  if (!caminho || !zip.tem(caminho)) return datas;
  const raiz = arvore(texto(zip, caminho));
  const personalizados = new Map<number, string>();
  for (const f of descendentes(raiz, "numFmt")) personalizados.set(Number(f.atributos.numFmtId), f.atributos.formatCode ?? "");
  const xfs = [...descendentes(raiz, "cellXfs")][0];
  (xfs?.filhos ?? []).filter((f) => f.nome === "xf").forEach((xf, indice) => {
    const id = Number(xf.atributos.numFmtId ?? "0");
    const formato = personalizados.get(id);
    if (formato !== undefined ? formatoDeData(formato) : FORMATOS_DATA_EMBUTIDOS.has(id)) datas.add(indice);
  });
  return datas;
}

function abrir(dados: Buffer): Pasta {
  const zip = new Zip(dados);
  const livro = "xl/workbook.xml";
  if (!zip.tem(livro)) throw new Error("Pasta de trabalho sem xl/workbook.xml");
  const raiz = arvore(texto(zip, livro));
  const rels = relacionamentos(zip, livro);
  const abas = [...descendentes(raiz, "sheet")].flatMap((s) => {
    const rel = rels.get(s.atributos.id ?? "");
    return rel && rel.tipo.endsWith("/worksheet") ? [{ nome: s.atributos.name ?? "", caminho: rel.alvo }] : [];
  });
  const compartilhados = [...rels.values()].find((r) => r.tipo.endsWith("/sharedStrings"))?.alvo;
  const estilos = [...rels.values()].find((r) => r.tipo.endsWith("/styles"))?.alvo;
  const prop = [...descendentes(raiz, "workbookPr")][0];
  return {
    zip,
    abas,
    textos: compartilhados && zip.tem(compartilhados) ? textosCompartilhados(zip, compartilhados) : [],
    datas: estilosDeData(zip, estilos),
    epoca1904: ["1", "true"].includes(prop?.atributos.date1904 ?? ""),
  };
}

function colunaDe(ref: string): number {
  let n = 0;
  for (const c of ref) {
    const k = c.charCodeAt(0);
    if (k < 65 || k > 90) break;
    n = n * 26 + (k - 64);
  }
  return n - 1;
}

const FORMATO_NUMERO = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function p2(n: number, largura = 2) {
  return String(n).padStart(largura, "0");
}

function horaIso(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const resto = ms % 1000;
  return `${p2(h)}:${p2(m)}:${p2(s)}${resto ? `.${p2(resto * 1000, 6)}` : ""}`;
}

/** `from_excel` do openpyxl: serial do Excel para data/hora ISO. */
function dataDoSerial(serial: number, epoca1904: boolean): Valor {
  const dia = Math.floor(serial);
  const ms = Math.round((serial - dia) * 86_400_000);
  if (serial >= 0 && serial < 1 && ms < 86_400_000) return { tipo: "data", iso: horaIso(ms) };
  const base = epoca1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const dias = !epoca1904 && serial > 0 && serial < 60 ? dia + 1 : dia;
  const quando = new Date(base + dias * 86_400_000 + ms);
  if (Number.isNaN(quando.getTime()) || quando.getUTCFullYear() < 1 || quando.getUTCFullYear() > 9999) {
    throw new Error("Data fora do intervalo");
  }
  const data = `${p2(quando.getUTCFullYear(), 4)}-${p2(quando.getUTCMonth() + 1)}-${p2(quando.getUTCDate())}`;
  return { tipo: "data", iso: `${data}T${horaIso(ms % 86_400_000)}` };
}

interface Celula {
  tipo: string;
  estilo: number;
  v: string | null;
  inline: string | null;
}

function valorDaCelula(pasta: Pasta, c: Celula): Valor {
  if (c.tipo === "inlineStr") return c.inline;
  const v = c.v;
  if (v === null || v === "") return null;
  switch (c.tipo) {
    case "s": {
      const t = pasta.textos[Number(v)];
      if (t === undefined) throw new Error("Texto compartilhado ausente");
      return t;
    }
    case "str":
    case "e":
      return v;
    case "b":
      return v === "1" || v === "true";
    case "d":
      return { tipo: "data", iso: v };
    default: {
      const n = v.trim();
      if (!FORMATO_NUMERO.test(n)) return v;
      if (pasta.datas.has(c.estilo)) return dataDoSerial(Number(n), pasta.epoca1904);
      return /[.eE]/.test(n) ? { tipo: "float", valor: Number(n) } : { tipo: "int", texto: BigInt(n).toString() };
    }
  }
}

/** Linhas não vazias da aba (até 40 colunas), com o número real da linha; para após 1000 linhas vazias seguidas. */
function* linhasDaAba(pasta: Pasta, caminho: string): Generator<Linha> {
  let ultimaLinha = 0;
  let vazias = 0;
  let linha = 0;
  let valores: Valor[] = [];
  let coluna = 0;
  let proximaColuna = 0;
  let celula: Celula | null = null;
  let alvo: "v" | "t" | null = null;
  let dentroDeInline = false;

  const fechaLinha = (): Linha | null => {
    vazias += linha - ultimaLinha - 1;
    if (vazias >= LINHAS_VAZIAS_MAX) throw new FimDaAba();
    ultimaLinha = linha;
    if (valores.some((v) => v !== null && v !== "")) {
      vazias = 0;
      return [linha, valores];
    }
    if (++vazias >= LINHAS_VAZIAS_MAX) throw new FimDaAba();
    return null;
  };

  try {
    for (const ev of eventos(texto(pasta.zip, caminho))) {
      if (ev.tipo === "abre") {
        if (ev.nome === "row") {
          linha = ev.atributos.r ? Number(ev.atributos.r) : ultimaLinha + 1;
          valores = [];
          proximaColuna = 0;
        } else if (ev.nome === "c") {
          coluna = ev.atributos.r ? colunaDe(ev.atributos.r) : proximaColuna;
          proximaColuna = coluna + 1;
          celula = { tipo: ev.atributos.t ?? "n", estilo: Number(ev.atributos.s ?? "0"), v: null, inline: null };
        } else if (celula && ev.nome === "v") alvo = "v";
        else if (celula && ev.nome === "is") dentroDeInline = true;
        else if (celula && dentroDeInline && ev.nome === "t") alvo = "t";
      } else if (ev.tipo === "fecha") {
        if (ev.nome === "v" || ev.nome === "t") alvo = null;
        else if (ev.nome === "is") dentroDeInline = false;
        else if (ev.nome === "c" && celula) {
          if (coluna < COLUNAS_MAX) {
            while (valores.length < coluna) valores.push(null);
            valores[coluna] = valorDaCelula(pasta, celula);
          }
          celula = null;
        } else if (ev.nome === "row") {
          const pronta = fechaLinha();
          if (pronta) yield pronta;
        }
      } else if (celula && alvo === "v") celula.v = (celula.v ?? "") + ev.texto;
      else if (celula && alvo === "t") celula.inline = (celula.inline ?? "") + ev.texto;
    }
  } catch (erro) {
    if (!(erro instanceof FimDaAba)) throw erro;
  }
}

/** Abas com valores já calculados (fórmulas em cache), na ordem da pasta de trabalho. */
export function* abasDoXlsx(dados: Buffer): Generator<{ nome: string; linhas: Generator<Linha> }> {
  const pasta = abrir(dados);
  for (const { nome, caminho } of pasta.abas) {
    yield { nome, linhas: linhasDaAba(pasta, caminho) };
  }
}
