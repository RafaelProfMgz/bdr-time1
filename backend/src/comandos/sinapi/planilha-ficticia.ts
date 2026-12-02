// Gera uma planilha FICTÍCIA no layout da "SINAPI_Referência_AAAA_MM.xlsx" para testar o importador.
// Códigos, descrições, coeficientes e preços são inventados; nada vem da tabela real da Caixa.
import ExcelJS from "exceljs";
import { UFS } from "./layout";

export type ValorFicticio = string | number | Date | null | { formula: string; result: number };
export type LinhaFicticia = ValorFicticio[];
export type AbasFicticias = Record<string, LinhaFicticia[]>;

/** Preço fictício por UF: só MT e SP têm valor; as outras UFs ficam vazias. */
function precos(mt: number | null, sp: number | null): ValorFicticio[] {
  return UFS.map((uf) => (uf === "MT" ? mt : uf === "SP" ? sp : null));
}

function custos(mt: [number | null, number | null], sp: [number | null, number | null]): ValorFicticio[] {
  return UFS.flatMap((uf) => (uf === "MT" ? mt : uf === "SP" ? sp : [null, null]));
}

const codigoComposicao = (codigo: number) => ({
  formula: `HYPERLINK("#"&CELL("address",OFFSET(Analítico!$B$1,MATCH(${codigo},Analítico!$B:$B,0)-1,3)),${codigo})`,
  result: 0,
});

function topo(mes: string, regime: string): LinhaFicticia[] {
  return [
    ["SINAPI - TABELA FICTÍCIA PARA TESTES"],
    [],
    ["Mês de Referência", mes],
    ["Data de emissão", "01/01/2000"],
    ["Regime", regime],
    [], [], [],
  ];
}

function insumos(mes: string, regime: string, fator: number): LinhaFicticia[] {
  return [
    ...topo(mes, regime),
    [],
    ["Classificação", "Código do Insumo", "Descrição do Insumo", "Unidade", "Origem de Preço", ...UFS],
    ["MATERIAL", 1001, "AREIA MÉDIA FICTÍCIA", "M3", "C", ...precos(100.5 * fator, 110.25 * fator)],
    ["MATERIAL", "00001002", "CIMENTO FICTÍCIO TIPO X", "KG", "CR", ...precos(null, 0.89 * fator)],
    ["MÃO DE OBRA", 1003, "PEDREIRO FICTÍCIO", "H", "C", ...precos(25 * fator, 1.2345e-7)],
  ];
}

function composicoes(mes: string, regime: string, fator: number): LinhaFicticia[] {
  return [
    ...topo(mes, regime),
    [null, null, null, null, ...UFS.flatMap((uf) => [uf, null])],
    ["Grupo", "Código da Composição", "Descrição", "Unidade", ...UFS.flatMap(() => ["Custo (R$)", "%AS"])],
    ["ARGAMASSAS", codigoComposicao(5001), "ARGAMASSA FICTÍCIA TRAÇO 1:3", "M3", ...custos([480.3 * fator, 0], [510.1, 0.012])],
    ["PISOS", codigoComposicao(5002), "CONTRAPISO FICTÍCIO E=3CM", "M2", ...custos([40.12 * fator, 0.5], [null, null])],
  ];
}

function analitico(mes: string): LinhaFicticia[] {
  return [
    ...topo(mes, "estrutura"),
    [],
    ["Grupo", "Código da Composição", "Tipo Item", "Código do Item", "Descrição", "Unidade", "Coeficiente", "Situação"],
    ["ARGAMASSAS", 5001, null, null, "ARGAMASSA FICTÍCIA TRAÇO 1:3", "M3", null, "COM PREÇO"],
    ["ARGAMASSAS", 5001, "INSUMO", 1001, "AREIA MÉDIA FICTÍCIA", "M3", 1.05, "COM PREÇO"],
    ["ARGAMASSAS", 5001, "INSUMO", 1002, "CIMENTO FICTÍCIO TIPO X", "KG", 320.5, "SEM PREÇO"],
    ["ARGAMASSAS", 5001, "INSUMO", 1003, "PEDREIRO FICTÍCIO", "H", null, "COM PREÇO"],
    ["PISOS", 5002, null, null, "CONTRAPISO FICTÍCIO E=3CM", "M2", null, "COM PREÇO"],
    ["PISOS", 5002, "COMPOSICAO", 5001, "ARGAMASSA FICTÍCIA TRAÇO 1:3", "M3", 0.0315, "COM PREÇO"],
    ["PISOS", 5002, "INSUMO", 1003, "PEDREIRO FICTÍCIO", "H", 0.00000125, "COM PREÇO"],
  ];
}

/** `fator` muda os preços do regime desonerado e permite simular uma reimportação com valores novos. */
export function abasFicticias(mes = "08/2026", fator = 1): AbasFicticias {
  return {
    Menu: [["Menu fictício"]],
    ISD: insumos(mes, "Sem Desoneração", fator),
    ICD: insumos(mes, "Com Desoneração", fator * 0.9),
    CSD: composicoes(mes, "Sem Desoneração", fator),
    CCD: composicoes(mes, "Com Desoneração", fator * 0.9),
    "Analítico": analitico(mes),
  };
}

export async function gravarPlanilhaFicticia(caminho: string, abas: AbasFicticias = abasFicticias()): Promise<void> {
  const livro = new ExcelJS.Workbook();
  for (const [nome, linhas] of Object.entries(abas)) {
    const planilha = livro.addWorksheet(nome);
    linhas.forEach((linha, i) => {
      linha.forEach((valor, c) => {
        if (valor !== null) planilha.getCell(i + 1, c + 1).value = valor;
      });
    });
    if (nome === "CSD" || nome === "CCD") {
      const linhaUf = linhas.findIndex((linha) => linha.includes("MT")) + 1;
      if (linhaUf > 0) UFS.forEach((_, i) => planilha.mergeCells(linhaUf, 5 + 2 * i, linhaUf, 6 + 2 * i));
    }
  }
  await livro.xlsx.writeFile(caminho);
}
