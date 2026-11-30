// Gera planilhas de gestão FICTÍCIAS para testar o importador. Nada aqui vem de arquivo ou cliente
// reais: nomes, códigos e valores são inventados.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import ExcelJS from "exceljs";

type Linha = (string | number | boolean | Date | null | { formula: string; result: number | string })[];

const dia = (a: number, m: number, d: number) => new Date(Date.UTC(a, m - 1, d));

function aba(livro: ExcelJS.Workbook, nome: string, linhas: Linha[], inicio = 1) {
  const planilha = livro.addWorksheet(nome);
  linhas.forEach((linha, i) => {
    linha.forEach((valor, c) => {
      if (valor === null) return;
      const celula = planilha.getCell(inicio + i, c + 1);
      celula.value = valor;
      if (valor instanceof Date) celula.numFmt = "yyyy-mm-dd";
    });
  });
  return planilha;
}

const OBRAS = [
  ["901", "901 - SPE Alfa Armazém", "Em andamento", "Armazém graneleiro"],
  ["902", "902 - SPE Beta Silo", "Finalizada", "Silo metálico"],
  ["903", "903 - SPE Gama", "Encerrada", null],
] as const;

function gestao(): ExcelJS.Workbook {
  const livro = new ExcelJS.Workbook();

  aba(livro, "Controle Orçamentos", [
    ["Controle de propostas (fictício)"],
    [],
    ["Ano", "Nº Proposta", "Cliente", "Descrição Obra", "Município", "Estado", "Início", "Nº Sienge", "Venda", "Custo Direto", "% Margem", "Observação", "Coluna Livre"],
    [2024, "24_001", "Cliente Alfa", "Armazém A", "Cidade Um", "MT", dia(2024, 2, 10), 901, 1500000.5, 1200000, 0.2, "ok", "livre 1"],
    [24, "24_002", "Cliente Beta", "Silo B", "Cidade Dois", "Goiás", null, 902, "n/d", { formula: "J5*1", result: 800000 }, "0,15", null, "livre 2"],
    [2023, "23_017", "Cliente Gama", "Galpão C", "Cidade Três", "PR", dia(2023, 5, 2), "9X", 98765432101234, 700000, 0.1, "texto longo da observação", null],
    [null, "24_003", "Sem ano", "Descartada", null, null, null, null, null, null, null, null, null],
    [2024, "24_004", "Cliente Delta", "Sem obra", "Cidade Quatro", "SP", dia(2024, 8, 30), null, 1000, 500, "-", true, "livre 4"],
  ]);

  aba(livro, "Banco de Dados GC", [
    ["Ano", "Obra", "Cód Família", "Família", "CC Atual", "Descrição Atual", "CC Original", "Descrição", "Orçado", "Realizado", "Comprometido", "Classe Custo", "Status da Obra", "Área Construída"],
    [2024, OBRAS[0][1], "100", "100 - Mobilização", "100.01", "Canteiro", "100.01", "Canteiro de obras", 50000.5, 42000.25, 3000, "Armazém", "Em andamento", 5000.5],
    [2024, OBRAS[0][1], null, "200 - Fundações", "200.01", "Estacas", "200.01", "Estacas hélice", 120000, { formula: "1000*60", result: 60000 }, null, "Armazém", "Em andamento", 5000.5],
    [2023, OBRAS[1][1], "100", "100 - Mobilização", "100.01", "Canteiro", "100.01", "Canteiro de obras", 30000, 31000, 0, "Silo", "Finalizada", 1200],
    [2023, OBRAS[2][1], "300", null, null, null, null, null, "#REF!", "abc", 10, null, "Encerrada", null],
    [2023, "Obra sem número", "300", "300 - Cobertura", "300.01", "Telhas", "300.01", "Telhas", 1, 1, 1, null, "Ativa", null],
    [2023, "904 - Sem status", "300", "300 - Cobertura", "300.02", "Calhas", "300.02", "Calhas", 2, 2, 2, null, null, null],
  ]);

  aba(livro, "Dados GC", [
    ["Tabela auxiliar"],
    ["Descrição", "Centro de Custo", "Especificação"],
    ["Canteiro de obras", "100.01", "Barracão, água e luz"],
    ["Estacas hélice contínua", "200.01", null],
    ["Sem centro", null, "Sem código"],
    [null, "999", "Sem descrição"],
  ]);

  const insumos: Linha[] = [["Centro de Custo", "Materiais", "un", "R$/un", "Qtd.", "Custo Orçado", "Referência"]];
  for (let i = 1; i <= 40; i++) {
    insumos.push([`200.${String(i).padStart(2, "0")}`, `Material fictício ${i}`, i % 2 ? "kg" : "m³", i * 1.25, i * 10, { formula: `D${i + 1}*E${i + 1}`, result: i * 1.25 * i * 10 }, i % 5 ? `REF-${i}` : null]);
  }
  insumos.splice(10, 0, ["Centro de Custo", "Subtítulo da seção", null, null, null, null, null]);
  insumos.splice(20, 0, [null, "Custo total da seção", null, null, null, 999999, null]);
  insumos.push([null, "Materiais", null, null, null, null, null]);
  aba(livro, "Materiais", [["Materiais fictícios"], ...insumos]);

  aba(livro, "Mão de Obra", [
    ["Centro de Custo", "Mão de Obra", "un", "R$/un", "Qtd.", "Custo Orçado", "Tipo"],
    ["300.01", "Servente", "h", 9.6, 1000, 9600, "Direta"],
    ["300.02", "Engenheiro", "h", 85, 100, 8500, null],
  ]);

  const historico = aba(livro, "Histórico Geral", [
    [null, null, null, "ESTACAS", null, "CONCRETO", null],
    ["OBRA", "STATUS", "CLASSE CUSTO", "Metros", "Unidades", "Volume m³", "Observação"],
    [OBRAS[0][1], "Em andamento", "Armazém graneleiro", 120.5, 10, "33,5", "primeira"],
    [OBRAS[1][1], "Finalizada", "Silo metálico", 80, "—", dia(2023, 1, 5), "segunda"],
    ["905 - Sem status", null, null, 1, 2, 3, null],
    [null, "Em andamento", null, 9, 9, 9, "sem obra"],
  ]);
  historico.mergeCells("D1:E1");

  aba(livro, "Armazéns Graneleiros", [
    ["Ano", "Obra", "Parede", "Vão", "Comp", "Proj", "Tipo", "Produto", "Área", "Capacidade", "Tipo de Estaca", "Peso Aço TOTAL", "Tx Aço AZ / m²"],
    [2024, OBRAS[0][1], "Metálica", 30.5, 100, "P1", "Piso plano", "Soja", 3050, 15000, "Hélice", 25000.75, 8.2],
    [2023, "906 - Sem cadastro", null, null, 60, null, null, null, null, null, null, null, null],
  ]);

  aba(livro, "Anotações", [["Livre"], ["linha a", 1, true], [null, null, null], ["linha b", dia(2024, 1, 1)]]);
  return livro;
}

function cop(): ExcelJS.Workbook {
  const livro = new ExcelJS.Workbook();
  aba(livro, "Relatório R01", [
    ["Relatório COP (fictício)"],
    ["Obra", OBRAS[0][1]],
    [],
    ["Unidade Construtiva", "Etapa", "Subetapa", "Projeto", "Nível", "Item", "Descrição Serviço", "Código GC", "Un.", "Qtd Orçado", "Preço Un Orç", "R$ Orç", "Qtd Projeto", "R$ Projeto", "Desvio Qtd", "Desvio R$ OrçxProj", "Tipo Desvio", "Observação/Justificativa"],
    ["Armazém", "Fundação", "Estacas", "P1", "1", "1.1", "Estaca hélice 40 cm", "200.01", "m", 1000, 118, 118000, 1100, 129800, 100, 11800, "Quantidade", "Ajuste de projeto"],
    ["Armazém", "Fundação", "Blocos", "P1", "1", "1.2", "Bloco de coroamento", "200.02", "m³", 50, 900.5, { formula: "J6*K6", result: 45025 }, null, null, null, null, null, null],
    ["Armazém", "Estrutura", null, "P1", "2", "2.1", null, null, null, 1, 1, 1, null, null, null, null, null, null],
  ]);

  const memorial: Linha[] = [
    [null, null, null, null, "Item", "GC", "Descrição", "un", "Qtde", "Custo unit insumo", "Material", "MDO", "Venda total"],
    ["Área", "m²", 5000.5, "1", "1", "200.01", "Fundações", "vb", 1, 1000, 600, 400, 1500],
    ["Obs", "Unid", "texto do memorial", "2", "1.1", "200.02", "Estacas", "m", 1000, 1.5, 1, 0.5, 2000],
    ["Qtd.", "m", "Qtd.", "2", "1.2", null, "Blocos", "m³", 10, 2.25, null, null, null],
  ];
  aba(livro, "Orçamento", memorial);
  aba(livro, "MC TOTAL", memorial);

  aba(livro, "Custo Sienge", [
    ["Nível", "Coluna1", "Descrição", "Cód. auxiliar referência", "Unidade", "Quant. orçada", "Preço unitário", "Preço total"],
    ["1", "01", "Serviços preliminares", "100.01", "vb", 1, 5000, 5000],
    ["2", "01.01", "Locação da obra", null, "m²", 5000.5, 1.1, { formula: "F3*G3", result: 5500.55 }],
  ]);
  aba(livro, "Cronograma", [["Mês", "Avanço"], [1, 0.1], [2, 0.35]]);
  return livro;
}

/** Grava `Gestão fictícia.xlsx` e `COP 901 fictício.xlsx` em `pasta`. */
export async function gerarPlanilhasFicticias(pasta: string): Promise<string[]> {
  await mkdir(pasta, { recursive: true });
  const arquivos = [join(pasta, "Gestão fictícia.xlsx"), join(pasta, "COP 901 fictício.xlsx")];
  await gestao().xlsx.writeFile(arquivos[0] as string);
  await cop().xlsx.writeFile(arquivos[1] as string);
  return arquivos;
}

if (require.main === module) {
  const destino = process.argv[2];
  if (!destino) {
    process.stderr.write("uso: planilha-ficticia <pasta>\n");
    process.exitCode = 2;
  } else {
    void gerarPlanilhasFicticias(destino).then((a) => a.forEach((x) => process.stdout.write(`${x}\n`)));
  }
}
