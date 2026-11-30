import assert from "node:assert/strict";
import { test } from "node:test";
import { revisaoDoNome, disciplinaDoCaminho } from "./arquivos";
import { camposTecnicos } from "./campos-tecnicos";
import { descobrirDelimitador, ErroCsv, lerCsv } from "./csv";
import { jsonDaLinha, linhaBruta, normalizar, numero, type Valor } from "./planilha";
import { reprFloat, strip } from "./texto";

// Os valores esperados vêm da execução do legado Python (`app.importar_obra`, `csv`, `app.popular_bdr`).

test("numero converte como o legado: arredonda por casa, recusa o que não cabe ou não é número", () => {
  const float = (valor: number): Valor => ({ tipo: "float", valor });
  assert.equal(numero(float(1234.5678901), "quantidade"), "1234.5679");
  assert.equal(numero("12.5", "custo_total"), "12.50");
  assert.equal(numero("1e3", "quantidade"), "1000.0000");
  assert.equal(numero("12,5", "quantidade"), null);
  assert.equal(numero("1e22", "quantidade"), null);
  assert.equal(numero(float(0.005), "custo_total"), "0.00");
  assert.equal(numero(float(0.015), "custo_total"), "0.02");
  assert.equal(numero(float(2.675), "custo_total"), "2.68");
  assert.equal(numero(float(-3.14159), "coeficiente"), "-3.141590");
  assert.equal(numero(float(99999999999.9999), "quantidade"), "99999999999.9999");
  assert.equal(numero("1000000000000", "quantidade"), null);
  assert.equal(numero("1_000.5", "quantidade"), "1000.5000");
  assert.equal(numero("  7 ", "quantidade"), "7.0000");
  assert.equal(numero("abc", "quantidade"), null);
  assert.equal(numero({ tipo: "int", texto: "12345678" }, "custo_total"), "12345678.00");
  assert.equal(numero(true, "quantidade"), null);
  assert.equal(numero(null, "quantidade"), null);
  assert.equal(numero({ tipo: "data", iso: "2024-01-01T00:00:00" }, "quantidade"), null);
  assert.equal(numero(float(Number.NaN), "quantidade"), null);
});

test("normalizar, revisão e disciplina seguem o legado", () => {
  assert.equal(normalizar("  Mão de  Obra: "), "mao de obra");
  assert.equal(normalizar("ÇÃO.Ünit."), "cao.unit");
  assert.equal(normalizar("descrição  do serviço."), "descricao do servico");
  assert.equal(revisaoDoNome("A_REV.005_x_R07.pdf"), "R07");
  assert.equal(revisaoDoNome("plan R1.xlsx"), "R1");
  assert.equal(revisaoDoNome("REV 12"), "R12");
  assert.equal(revisaoDoNome("sem.pdf"), null);
  assert.equal(revisaoDoNome("x_R1234_.pdf"), null);
  assert.equal(disciplinaDoCaminho("arquivo.pdf"), null);
  assert.equal(disciplinaDoCaminho("Civil/arquivo.pdf"), "Civil");
  assert.equal(disciplinaDoCaminho("Obra/Estrutura/x/arquivo.pdf"), "Estrutura");
});

test("repr de float igual ao do Python", () => {
  assert.equal(reprFloat(0.1), "0.1");
  assert.equal(reprFloat(1.0), "1.0");
  assert.equal(reprFloat(1e16), "1e+16");
  assert.equal(reprFloat(1.5e-5), "1.5e-05");
  assert.equal(reprFloat(100), "100.0");
  assert.equal(reprFloat(0.0001234), "0.0001234");
  assert.equal(reprFloat(12345678901234567), "1.2345678901234568e+16");
  assert.equal(strip("\x1c a \u00a0"), "a");
});

test("linha bruta: valores como JSON do legado", () => {
  const linha: Valor[] = [
    "Texto", { tipo: "float", valor: 2 }, { tipo: "int", texto: "3" }, "#REF!", { tipo: "decimal", texto: "1234" },
    { tipo: "data", iso: "2024-03-05T00:00:00" }, true, null, "  ", null,
  ];
  const bruta = linhaBruta(linha);
  assert.equal(jsonDaLinha(bruta ?? []), '["Texto",2.0,3,null,1234.0,"2024-03-05T00:00:00",true]');
  assert.equal(linhaBruta([null, "", "   "]), null);
});

test("sniffer e leitor de CSV iguais ao csv do Python", () => {
  const caso = (texto: string, delimitador: string, linhas: string[][]) => {
    assert.equal(descobrirDelimitador(texto.slice(0, 5000)), delimitador);
    assert.deepEqual(lerCsv(texto, delimitador), linhas);
  };
  caso("descricao;un;qtd\nTubo;m;10,5\nCabo;m;1.234,5\n", ";", [["descricao", "un", "qtd"], ["Tubo", "m", "10,5"], ["Cabo", "m", "1.234,5"]]);
  caso("a,b,c\n1,2,3\n4,5,6\n", ",", [["a", "b", "c"], ["1", "2", "3"], ["4", "5", "6"]]);
  caso('"x;y";z\n"a""b";c\n', ";", [["x;y", "z"], ['a"b', "c"]]);
  caso("Item\tDescricao\tUn\n1\tTubo\tm\n", "\t", [["Item", "Descricao", "Un"], ["1", "Tubo", "m"]]);
  caso("a|b|c\n1|2|3\n\n4|5|6\n", "|", [["a", "b", "c"], ["1", "2", "3"], [], ["4", "5", "6"]]);
  const semDelimitador = (texto: string, linhas: string[][]) => {
    assert.throws(() => descobrirDelimitador(texto), ErroCsv);
    assert.deepEqual(lerCsv(texto, ";"), linhas);
  };
  semDelimitador("um texto sem delimitador\noutra linha\n", [["um texto sem delimitador"], ["outra linha"]]);
  semDelimitador("descricao;un\r\nTubo;m\r\n\r\nCabo;m", [["descricao", "un"], ["Tubo", "m"], [], ["Cabo", "m"]]);
  semDelimitador('campo "com aspas\nquebra";outro\nx;y\n', [['campo "com aspas'], ['quebra"', "outro"], ["x", "y"]]);
  semDelimitador("a;b;c\n1;2\n3;4;5;6\n", [["a", "b", "c"], ["1", "2"], ["3", "4", "5", "6"]]);
});

test("campos técnicos iguais aos do legado, com trecho e página de origem", () => {
  const campos = camposTecnicos([
    [1, "Proposta fictícia de armazém."],
    [1, "Silo com diâmetro Ø = 18,42 m para o armazém."],
    [2, "Capacidade de 53.275 sacas em total."],
    [2, "Casa de Máquinas 120 m² em planta"],
    [3, "Secador de 40 ton/h e Pré-limpeza 80 t/h."],
    [3, "Fundação em estacas hélice contínua sob os silos."],
    [null, "Silo 2.5 diâmetro 10 m²"],
  ]);
  assert.deepEqual(
    campos.map((c) => [c.campo, c.valor, c.unidade, c.pagina]),
    [
      ["capacidade_sacas", "53275", "sc", 2],
      ["capacidade", "3196.5", "t", 2],
      ["diametro_silo", "18.42", "m", 1],
      ["area_casa_maquinas", "120", "m²", 2],
      ["vazao_secador", "40", "t/h", 3],
      ["vazao_pre_limpeza", "80", "t/h", 3],
      ["fundacao", "Estaca hélice contínua", null, 3],
    ],
  );
  assert.match(campos[0]?.trecho ?? "", /Capacidade de 53\.275 sacas/);
  assert.match(campos[1]?.trecho ?? "", /convertido: saca de 60 kg/);
  assert.deepEqual(camposTecnicos([[1, "Nada técnico aqui"]]), []);
});
