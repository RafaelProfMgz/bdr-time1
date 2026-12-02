import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { camposTecnicos } from "./campos-tecnicos";
import { criarDocx, criarXlsx } from "./fabrica-teste";
import { avaliar, type Esperado, type Gabarito } from "./gabarito";
import { ler, type Leitores } from "./leitores";
import { extrairItens } from "./planilha";
import { type DocumentoLido } from "./processamento";
import { abasDoXlsx } from "./xlsx";

const pasta = mkdtempSync(join(tmpdir(), "gabarito-"));
after(() => rmSync(pasta, { recursive: true, force: true }));

/** PDF de verdade (uma página por lista de linhas), com o texto em operadores `Tj`. */
function criarPdf(paginas: string[][]): Buffer {
  const objetos: string[] = [];
  const kids = paginas.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objetos.push("<< /Type /Catalog /Pages 2 0 R >>");
  objetos.push(`<< /Type /Pages /Kids [${kids}] /Count ${paginas.length} >>`);
  objetos.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  for (const [i, linhas] of paginas.entries()) {
    const conteudo = `BT /F1 11 Tf 72 760 Td 14 TL ${linhas.map((l) => `(${l.replace(/[()\\]/g, "\\$&")}) Tj T*`).join(" ")} ET`;
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objetos.push(`<< /Length ${Buffer.byteLength(conteudo, "latin1")} >>\nstream\n${conteudo}\nendstream`);
  }
  let corpo = "%PDF-1.4\n";
  const posicoes: number[] = [];
  for (const [i, o] of objetos.entries()) {
    posicoes.push(Buffer.byteLength(corpo, "latin1"));
    corpo += `${i + 1} 0 obj\n${o}\nendobj\n`;
  }
  const xref = Buffer.byteLength(corpo, "latin1");
  corpo += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${posicoes.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}`;
  corpo += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(corpo, "latin1");
}

/** Faz o papel do serviço de processamento (testado em workers/processamento): texto de cada página do PDF gerado acima. */
const leitores: Leitores = {
  processamento: {
    async documento(_ext, conteudo): Promise<DocumentoLido> {
      const paginas = [...conteudo.toString("latin1").matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) =>
        [...(m[1] as string).matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((t) => (t[1] as string).replace(/\\(.)/g, "$1")).join("\n"));
      return {
        metodo: "pdf", paginas: paginas.length, metadados: {}, truncado: false, tabelas: [],
        partes: paginas.map((texto, i) => ({ parte: i + 1, pagina: i + 1, aba: null, linha: null, texto })),
      };
    },
  },
};

const v = (valor: string, unidade: string | null = null): Esperado => ({ valor, unidade });
const CAMPOS_TEXTO = ["capacidade_sacas", "capacidade", "diametro_silo", "area_casa_maquinas", "vazao_secador", "vazao_pre_limpeza", "fundacao"];

const DOCUMENTOS_TEXTO: Record<string, Buffer | string> = {
  "memorial-silo.txt":
    "Memorial descritivo fictício\n\nUnidade armazenadora com capacidade de 12.000 sacas.\n"
    + "Silo metálico com diâmetro 18,33 m e fundação em estacas hélice contínua.\nSecador de 60 t/h.",
  "memorial-armazem.docx": criarDocx(["Memorial fictício do armazém.", "Casa de Máquinas 45,5 m² em planta.", "Fundação em sapata corrida."]),
  "proposta.pdf": criarPdf([
    ["Proposta técnica fictícia", "Pré-limpeza de 120 t/h e Secador - 80 t/h."],
    ["Capacidade de 3.500 sacas por silo.", "Estaca hélice contínua com diâmetro de 40 cm."],
  ]),
};

const GABARITO_TEXTO: Gabarito = {
  "memorial-silo.txt": {
    capacidade_sacas: v("12000", "sc"), capacidade: v("720", "t"), diametro_silo: v("18.33", "m"), area_casa_maquinas: null,
    vazao_secador: v("60", "t/h"), vazao_pre_limpeza: null, fundacao: v("Estaca hélice contínua"),
  },
  "memorial-armazem.docx": {
    capacidade_sacas: null, capacidade: null, diametro_silo: null, area_casa_maquinas: v("45.5", "m²"),
    vazao_secador: null, vazao_pre_limpeza: null, fundacao: null,
  },
  "proposta.pdf": {
    capacidade_sacas: v("3500", "sc"), capacidade: v("210", "t"), diametro_silo: null, area_casa_maquinas: null,
    vazao_secador: v("80", "t/h"), vazao_pre_limpeza: v("120", "t/h"), fundacao: v("Estaca hélice contínua"),
  },
};

const PLANILHA = criarXlsx({
  "Orçamento": [
    ["Orçamento fictício"],
    null,
    ["Item", "Descrição", "Un", "Qtd", "R$ Unit", "Total"],
    ["1.1", "Concreto fck 30 MPa", "m3", 42.5, 520, 22100],
    ["1.2", "Aço CA-50", "kg", 1250.5, 8.9, null],
    ["1.3", "Mobilização de equipe", null, 1, null, 15000],
  ],
});
const CAMPOS_ITEM = ["unidade", "quantidade", "custo_unitario", "custo_total"] as const;
const GABARITO_PLANILHA: Gabarito = {
  "Orçamento!4": { unidade: v("m3"), quantidade: v("42.5000"), custo_unitario: v("520.0000"), custo_total: v("22100.00") },
  "Orçamento!5": { unidade: v("kg"), quantidade: v("1250.5000"), custo_unitario: v("8.9000"), custo_total: null },
  "Orçamento!6": { unidade: null, quantidade: v("1.0000"), custo_unitario: null, custo_total: v("15000.00") },
};

async function extrairTextos(): Promise<Gabarito> {
  const extraido: Gabarito = {};
  for (const [nome, conteudo] of Object.entries(DOCUMENTOS_TEXTO)) {
    writeFileSync(join(pasta, nome), conteudo);
    const leitura = await ler(join(pasta, nome), leitores);
    const campos = camposTecnicos(leitura.partes);
    extraido[nome] = Object.fromEntries(CAMPOS_TEXTO.map((c) => {
      const achado = campos.find((x) => x.campo === c);
      return [c, achado ? v(achado.valor, achado.unidade) : null];
    }));
  }
  return extraido;
}

function extrairPlanilha(): Gabarito {
  const extraido: Gabarito = {};
  for (const { nome, linhas } of abasDoXlsx(PLANILHA)) {
    for (const item of extrairItens(linhas)) {
      const valores = { unidade: item.unidade, quantidade: item.quantidade, custo_unitario: item.custoUnitario, custo_total: item.custoTotal };
      extraido[`${nome}!${item.linha}`] = Object.fromEntries(CAMPOS_ITEM.map((c) => [c, valores[c] === null ? null : v(valores[c])]));
    }
  }
  return extraido;
}

test("gabarito sintético: textos (TXT, DOCX, PDF) têm todos os campos certos e todas as lacunas vazias", async () => {
  const q = avaliar(GABARITO_TEXTO, await extrairTextos());
  assert.deepEqual(q.divergencias, []);
  assert.equal(q.campos, 11);
  assert.equal(q.lacunas, 10);
  assert.equal(q.pctCorretos, 100);
  assert.equal(q.pctLacunasSinalizadas, 100);
});

test("gabarito sintético: itens da planilha com unidade, quantidade e custos na escala da coluna", () => {
  const q = avaliar(GABARITO_PLANILHA, extrairPlanilha());
  assert.deepEqual(q.divergencias, []);
  assert.deepEqual([q.pctCorretos, q.pctLacunasSinalizadas], [100, 100]);
});

test("avaliar: valor ou unidade errados contam como erro; valor inventado numa lacuna não conta como sinalizada", () => {
  const gabarito: Gabarito = { d: { a: v("1", "m"), b: v("2", "t"), c: null, e: null } };
  const q = avaliar(gabarito, { d: { a: v("1", "m"), b: v("2", "kg"), c: v("0", "m") } });
  assert.deepEqual([q.campos, q.corretos, q.lacunas, q.lacunasSinalizadas], [2, 1, 2, 1]);
  assert.deepEqual([q.pctCorretos, q.pctLacunasSinalizadas], [50, 50]);
  assert.deepEqual(q.divergencias.map((d) => d.campo), ["b", "c"]);
});

test("avaliar: sem campos ou sem lacunas a porcentagem é null, nunca zero", () => {
  const q = avaliar({ d: { a: null } }, {});
  assert.equal(q.pctCorretos, null);
  assert.equal(q.pctLacunasSinalizadas, 100);
  assert.equal(avaliar({}, {}).pctLacunasSinalizadas, null);
});
