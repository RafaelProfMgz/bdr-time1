import assert from "node:assert/strict";
import { test } from "node:test";
import { ArquivoRecusado, COLUNAS_MAXIMAS, DESCOMPACTADO_MAXIMO, LINHAS_MAXIMAS, LINHAS_VAZIAS_MAX, TAMANHO_MAXIMO } from "../../domain/importacao/planilha";
import { ALERTA_MACROS, ALERTA_VINCULOS, lerPlanilha } from "./leitor-planilha";
import { comMacros, reempacotar, xlsx, zip } from "./planilhas-de-teste";

const recusa = (padrao: RegExp) => (erro: unknown) => erro instanceof ArquivoRecusado && padrao.test(erro.message);
const textos = (linhas: { celulas: ({ texto: string } | null)[] }[]) => linhas.map((linha) => linha.celulas.map((c) => c?.texto ?? null));

test("CSV com ponto e vírgula, BOM e acentos: separador detectado, cabeçalho e linhas", async () => {
  const csv = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(
    "Razão social;CNPJ;Cidade\r\nAçoforte Exemplo Ltda;\"11.444.777/0001-61\";São João\r\n;;\r\n\"Linha; com aspas \"\"duplas\"\"\";;\"Cidade\ncom quebra\"\r\n",
  )]);
  const tabela = await lerPlanilha("fornecedores.csv", csv);
  assert.equal(tabela.formato, "csv");
  assert.equal(tabela.separador, ";");
  assert.equal(tabela.linha_cabecalho, 1);
  assert.deepEqual(tabela.cabecalhos, ["Razão social", "CNPJ", "Cidade"]);
  assert.deepEqual(tabela.linhas.map((l) => l.numero), [2, 4]);
  assert.deepEqual(textos(tabela.linhas), [
    ["Açoforte Exemplo Ltda", "11.444.777/0001-61", "São João"],
    ["Linha; com aspas \"duplas\"", null, "Cidade\ncom quebra"],
  ]);
  assert.equal(tabela.linhas[0].celulas[1]?.tipo, "texto");
});

test("CSV com vírgula é detectado e o separador pode ser corrigido", async () => {
  const csv = Buffer.from("Razão social,Cidade\nExemplo A,Curitiba\n");
  assert.equal((await lerPlanilha("a.csv", csv)).separador, ",");
  const corrigido = await lerPlanilha("a.csv", csv, { separador: ";" });
  assert.equal(corrigido.separador, ";");
  assert.deepEqual(corrigido.cabecalhos, ["Razão social,Cidade"]);
});

test("CSV: linha do cabeçalho escolhida e linhas vazias seguidas encerram a leitura", async () => {
  const vazias = "\n".repeat(LINHAS_VAZIAS_MAX);
  const csv = Buffer.from(`Relatório\n\nNome;UF\nExemplo;SP\n${vazias}Depois do corte;RJ\n`);
  const tabela = await lerPlanilha("a.csv", csv, { linha_cabecalho: 3 });
  assert.deepEqual(tabela.cabecalhos, ["Nome", "UF"]);
  assert.deepEqual(textos(tabela.linhas), [["Exemplo", "SP"]]);
  await assert.rejects(lerPlanilha("a.csv", csv, { linha_cabecalho: 2 }), recusa(/linha 2 está vazia/));
});

test("CSV fora de UTF-8 é recusado com a orientação de conversão", async () => {
  const latin1 = Buffer.from("Raz\xe3o social\nExemplo\n", "latin1");
  await assert.rejects(lerPlanilha("a.csv", latin1), recusa(/não está em UTF-8.*CSV UTF-8/));
  await assert.rejects(lerPlanilha("a.csv", Buffer.from([0xff, 0xfe, 0x41, 0x00])), recusa(/UTF-8/));
});

test("limites: tamanho, linhas, colunas, vazio e extensão", async () => {
  await assert.rejects(lerPlanilha("a.csv", Buffer.alloc(TAMANHO_MAXIMO + 1, 0x41)), recusa(/10 MiB/));
  const muitas = Buffer.from(`Nome\n${"x\n".repeat(LINHAS_MAXIMAS + 1)}`);
  await assert.rejects(lerPlanilha("a.csv", muitas), recusa(/mais de 5\.000 linhas/));
  assert.equal((await lerPlanilha("a.csv", Buffer.from(`Nome\n${"x\n".repeat(LINHAS_MAXIMAS)}`))).linhas.length, LINHAS_MAXIMAS);
  const largas = Buffer.from(`${Array.from({ length: COLUNAS_MAXIMAS + 1 }, (_, i) => `c${i}`).join(";")}\n`);
  await assert.rejects(lerPlanilha("a.csv", largas), recusa(/mais de 200 colunas/));
  await assert.rejects(lerPlanilha("a.csv", Buffer.from("\n\n;;\n")), recusa(/nenhuma linha preenchida/));
  await assert.rejects(lerPlanilha("a.csv", Buffer.alloc(0)), recusa(/vazio/));
  await assert.rejects(lerPlanilha("a.xls", Buffer.from("x")), recusa(/\.xls não aceito/));
  await assert.rejects(lerPlanilha("a.pdf", Buffer.from("x")), recusa(/\.pdf não aceito/));
});

test("tipo real: CSV que é Excel, Excel que não é zip, protegido e corrompido", async () => {
  const planilha = await xlsx({ A: [["Nome"], ["Exemplo"]] });
  await assert.rejects(lerPlanilha("a.csv", planilha), recusa(/é uma planilha do Excel/));
  await assert.rejects(lerPlanilha("a.xlsx", Buffer.from("Nome;UF\n")), recusa(/não é uma planilha \.xlsx válida/));
  const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(512)]);
  await assert.rejects(lerPlanilha("a.xlsx", ole), recusa(/protegido por senha/));
  await assert.rejects(lerPlanilha("a.xlsx", planilha.subarray(0, planilha.length - 30)), recusa(/corrompido/));
  const documento = zip([{ nome: "[Content_Types].xml", dados: Buffer.from("<Types><Override ContentType=\"application/msword\"/></Types>") }]);
  await assert.rejects(lerPlanilha("a.xlsx", documento), recusa(/não é uma planilha \.xlsx do Excel/));
});

test("zip que se declara grande demais depois de descompactado é recusado antes de abrir", async () => {
  const planilha = await xlsx({ A: [["Nome"], ["Exemplo"]] });
  const bomba = reempacotar(planilha, (_nome, dados) => dados, [{ nome: "xl/media/bomba.bin", dados: Buffer.alloc(10), declarado: 200 * 1024 * 1024 }]);
  await assert.rejects(lerPlanilha("a.xlsx", bomba), recusa(/grande demais depois de descompactada/));
});

test("zip que declara pouco e infla mais é medido pelo tamanho real", async () => {
  const planilha = await xlsx({ A: [["Nome"], ["Exemplo"]] });
  const mentirosa = reempacotar(planilha, (_nome, dados) => dados, [{ nome: "xl/media/mente.bin", dados: Buffer.alloc(64 * 1024), declarado: 10 }]);
  await assert.rejects(lerPlanilha("a.xlsx", mentirosa), recusa(/tamanho declarado de um arquivo interno não confere/));
  const bomba = reempacotar(planilha, (_nome, dados) => dados,
    [{ nome: "xl/media/bomba.bin", dados: Buffer.alloc(DESCOMPACTADO_MAXIMO + 1), declarado: 10 }]);
  assert.ok(bomba.length < TAMANHO_MAXIMO);
  await assert.rejects(lerPlanilha("a.xlsx", bomba), recusa(/grande demais depois de descompactada/));
  const metodo = Buffer.from(planilha);
  metodo.writeUInt16LE(12, metodo.readUInt32LE(metodo.length - 6) + 10);
  await assert.rejects(lerPlanilha("a.xlsx", metodo), recusa(/compressão não suportada/));
});

test("XLSX: a escolha automática ignora abas ocultas, que continuam listadas e escolhíveis", async () => {
  const planilha = await xlsx({ Oculta: [["Nome"], ["Escondido"]], Visivel: [["Nome"], ["À vista"]] }, ["Oculta"]);
  const automatica = await lerPlanilha("a.xlsx", planilha);
  assert.deepEqual(automatica.abas, ["Oculta", "Visivel"]);
  assert.equal(automatica.aba, "Visivel");
  assert.deepEqual(textos(automatica.linhas), [["À vista"]]);
  assert.deepEqual(textos((await lerPlanilha("a.xlsx", planilha, { aba: "Oculta" })).linhas), [["Escondido"]]);
  const soOculta = await xlsx({ Oculta: [["Nome"], ["Escondido"]] }, ["Oculta"]);
  await assert.rejects(lerPlanilha("a.xlsx", soOculta), recusa(/nenhuma linha preenchida/));
});

test("XLSX: aba com mais de 5.000 linhas de dados é recusada", async () => {
  const planilha = await xlsx({ Dados: [["Nome"], ...Array.from({ length: LINHAS_MAXIMAS + 1 }, (_, i) => [`Linha ${i}`])] });
  await assert.rejects(lerPlanilha("a.xlsx", planilha), recusa(/mais de 5\.000 linhas/));
});

test("XLSX com várias abas: escolha da aba e da linha do cabeçalho, tipos das células", async () => {
  const planilha = await xlsx({
    Capa: [],
    Fornecedores: [["Título do relatório"], [], ["Razão social", "CNPJ", "Ativo", "Desde", "Total"],
      ["Exemplo Um", 11444777000161, true, new Date(Date.UTC(2026, 0, 2)), { formula: "1+1" }],
      ["Exemplo Dois", "00990011000166", false, null, { formula: "1+1", result: 2 }]],
    Outra: [["Nome"], ["Só nesta aba"]],
  });
  const automatica = await lerPlanilha("a.xlsx", planilha);
  assert.deepEqual(automatica.abas, ["Capa", "Fornecedores", "Outra"]);
  assert.equal(automatica.aba, "Fornecedores");
  assert.deepEqual(automatica.cabecalhos, ["Título do relatório", null, null, null, null]);

  const tabela = await lerPlanilha("a.xlsx", planilha, { aba: "Fornecedores", linha_cabecalho: 3 });
  assert.deepEqual(tabela.cabecalhos, ["Razão social", "CNPJ", "Ativo", "Desde", "Total"]);
  const [um, dois] = tabela.linhas;
  assert.equal(um.numero, 4);
  assert.deepEqual(um.celulas[1], { tipo: "numero", texto: "11444777000161", numero: 11444777000161 });
  assert.deepEqual(um.celulas[2], { tipo: "booleano", texto: "VERDADEIRO", valor: true });
  assert.deepEqual(um.celulas[3], { tipo: "data", texto: "2026-01-02" });
  assert.deepEqual(um.celulas[4], { tipo: "formula_sem_valor", texto: "=1+1" });
  assert.deepEqual(dois.celulas[1], { tipo: "texto", texto: "00990011000166" });
  assert.deepEqual(dois.celulas[4], { tipo: "numero", texto: "2", numero: 2 });
  assert.deepEqual(tabela.alertas, []);

  assert.deepEqual(textos((await lerPlanilha("a.xlsx", planilha, { aba: "Outra" })).linhas), [["Só nesta aba"]]);
  await assert.rejects(lerPlanilha("a.xlsx", planilha, { aba: "Inexistente" }), recusa(/aba "Inexistente" não existe/));
});

test("XLSM: macros nunca são executadas nem lidas, só os valores; .xlsx com macro é recusado", async () => {
  const comVba = comMacros(await xlsx({ Dados: [["Razão social"], ["Exemplo Macro"]] }));
  const tabela = await lerPlanilha("a.xlsm", comVba);
  assert.equal(tabela.formato, "xlsm");
  assert.deepEqual(textos(tabela.linhas), [["Exemplo Macro"]]);
  assert.deepEqual(tabela.alertas, [ALERTA_MACROS]);
  await assert.rejects(lerPlanilha("a.xlsx", comVba), recusa(/\.xlsx contém macros/));

  const semVba = await lerPlanilha("a.xlsm", await xlsx({ Dados: [["Razão social"], ["Sem macro"]] }));
  assert.deepEqual(semVba.alertas, []);
  const vinculada = reempacotar(await xlsx({ Dados: [["Razão social"], ["Exemplo"]] }), (_n, d) => d,
    [{ nome: "xl/externalLinks/externalLink1.xml", dados: Buffer.from("<externalLink/>") }]);
  assert.deepEqual((await lerPlanilha("a.xlsx", vinculada)).alertas, [ALERTA_VINCULOS]);
});
