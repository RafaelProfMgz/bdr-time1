import assert from "node:assert/strict";
import test from "node:test";
import {
  filtrarMateriais,
  normalizarBuscaMaterial,
  ordenarMateriais,
} from "../lib/tabela-materiais.ts";

const COLUNAS = [
  "descricao",
  "n",
  "quantidade-media",
  "quantidade-mediana",
  "quantidade-moda",
  "taxa-mediana",
  "custo-mediana",
];
const DIRECOES = ["asc", "desc"];

function criarGerador(seed) {
  let estado = seed >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 0x1_0000_0000;
  };
}

function inteiro(gerar, minimo, maximo) {
  return minimo + Math.floor(gerar() * (maximo - minimo + 1));
}

function resumo({ n = 2, media = 1, mediana = 1, moda = 1 } = {}) {
  return { n, media, mediana, moda, min: 0, max: 100 };
}

function material(chave, {
  descricao = `Material fictício ${chave}`,
  n = 2,
  quantidadeMedia = 1,
  quantidadeMediana = 1,
  quantidadeModa = 1,
  taxaMediana = 1,
  custoMediana = 1,
} = {}) {
  return {
    chave,
    descricao,
    unidade: "un",
    usos: [],
    quantidade: resumo({
      n,
      media: quantidadeMedia,
      mediana: quantidadeMediana,
      moda: quantidadeModa,
    }),
    taxaM2: taxaMediana === null ? null : resumo({ mediana: taxaMediana }),
    custo: custoMediana === null ? null : resumo({ mediana: custoMediana }),
  };
}

function valorDaColuna(item, coluna) {
  switch (coluna) {
    case "descricao": return item.descricao;
    case "n": return item.quantidade.n;
    case "quantidade-media": return item.quantidade.media;
    case "quantidade-mediana": return item.quantidade.mediana;
    case "quantidade-moda": return item.quantidade.moda;
    case "taxa-mediana": return item.taxaM2?.mediana;
    case "custo-mediana": return item.custo?.mediana;
    default: throw new Error(`Coluna não testada: ${coluna}`);
  }
}

function compararPreenchidos(a, b) {
  if (typeof a === "string" && typeof b === "string") {
    return a.localeCompare(b, "pt-BR", { sensitivity: "base", numeric: true });
  }
  return Number(a) - Number(b);
}

function varianteComDiacriticosECaixa(texto, gerar) {
  const variantes = {
    a: ["a", "á", "ã"],
    c: ["c", "ç"],
    e: ["e", "é", "ê"],
    i: ["i", "í"],
    o: ["o", "ó", "õ"],
    u: ["u", "ú"],
  };

  return Array.from(texto, (letra) => {
    const opcoes = variantes[letra] ?? [letra];
    const escolhida = opcoes[inteiro(gerar, 0, opcoes.length - 1)];
    return gerar() < 0.5 ? escolhida : escolhida.toLocaleUpperCase("pt-BR");
  }).join("");
}

test("normalização segue NFD, remove diacríticos e usa caixa pt-BR", () => {
  assert.equal(normalizarBuscaMaterial("  ÁÇÕ ÊÍÚ  "), "  aco eiu  ");
});

test("filtro encontra aço sem diferenciar acento ou caixa", () => {
  const entrada = [
    material("aco-1", { descricao: "AÇO CA-50" }),
    material("aco-2", { descricao: "Tubo de aco galvanizado" }),
    material("cimento", { descricao: "Cimento CP-II" }),
  ];

  assert.deepEqual(
    filtrarMateriais(entrada, "aÇo").map(({ chave }) => chave),
    ["aco-1", "aco-2"],
  );
});

test("filtro vazio devolve uma cópia na ordem original", () => {
  const entrada = [material("b"), material("a")];
  const resultado = filtrarMateriais(entrada, "  \n\t");

  assert.notStrictEqual(resultado, entrada);
  assert.deepEqual(resultado, entrada);
});

test("ordenação mantém ausentes no fim e trata zero como número nas duas direções", () => {
  const entrada = [
    material("ausente", { custoMediana: null }),
    material("dez", { custoMediana: 10 }),
    material("zero", { custoMediana: 0 }),
  ];

  assert.deepEqual(
    ordenarMateriais(entrada, "custo-mediana", "asc").map(({ chave }) => chave),
    ["zero", "dez", "ausente"],
  );
  assert.deepEqual(
    ordenarMateriais(entrada, "custo-mediana", "desc").map(({ chave }) => chave),
    ["dez", "zero", "ausente"],
  );
});

test("ordenação é estável e não altera a entrada", () => {
  const entrada = [
    material("primeiro", { quantidadeMediana: 3 }),
    material("segundo", { quantidadeMediana: 3 }),
    material("terceiro", { quantidadeMediana: 1 }),
  ];
  const copia = structuredClone(entrada);

  assert.deepEqual(
    ordenarMateriais(entrada, "quantidade-mediana", "asc").map(({ chave }) => chave),
    ["terceiro", "primeiro", "segundo"],
  );
  assert.deepEqual(entrada, copia);
});

// Feature: frontend-melhorias-ui-ux, Property 14: O filtro de materiais é invariável a caixa e diacríticos.
// **Validates: Requirements 5.2, 5.3, 5.16**
test("Property 14: variantes de caixa e diacríticos produzem os mesmos resultados", () => {
  const gerar = criarGerador(0x14ac3e70);
  const alfabeto = "aceiou";

  for (let caso = 0; caso < 500; caso += 1) {
    const tamanho = inteiro(gerar, 1, 18);
    let base = "";
    for (let indice = 0; indice < tamanho; indice += 1) {
      base += alfabeto[inteiro(gerar, 0, alfabeto.length - 1)];
    }

    const descricao = varianteComDiacriticosECaixa(base, gerar);
    const termo = varianteComDiacriticosECaixa(base, gerar);
    const entrada = [
      material(`correspondente-${caso}`, { descricao }),
      material(`controle-${caso}`, { descricao: "zzzzzz" }),
    ];
    const copia = structuredClone(entrada);

    assert.equal(normalizarBuscaMaterial(descricao), normalizarBuscaMaterial(termo));
    assert.deepEqual(
      filtrarMateriais(entrada, termo).map(({ chave }) => chave),
      [`correspondente-${caso}`],
    );
    assert.deepEqual(entrada, copia);
  }
});

// Feature: frontend-melhorias-ui-ux, Property 15: Filtro vazio é identidade.
// **Validates: Requirements 5.4, 5.14**
test("Property 15: qualquer filtro vazio preserva itens, ordem e entrada", () => {
  const gerar = criarGerador(0x15f11720);
  const termosVazios = ["", " ", "\t", "\n", "  \r\n\t  "];

  for (let caso = 0; caso < 500; caso += 1) {
    const entrada = Array.from(
      { length: inteiro(gerar, 0, 50) },
      (_, indice) => material(`${caso}-${indice}`, {
        descricao: `Material fictício ${inteiro(gerar, 0, 20)}`,
      }),
    );
    const copia = structuredClone(entrada);
    const termo = termosVazios[inteiro(gerar, 0, termosVazios.length - 1)];
    const resultado = filtrarMateriais(entrada, termo);

    assert.notStrictEqual(resultado, entrada);
    assert.deepEqual(resultado, entrada);
    assert.deepEqual(entrada, copia);
  }
});

// Feature: frontend-melhorias-ui-ux, Property 16: Ordenação é monotônica e mantém ausentes no fim.
// **Validates: Requirements 5.5, 5.6, 5.15, 5.17**
test("Property 16: todas as colunas e direções são estáveis, imutáveis e deixam ausentes no fim", () => {
  const gerar = criarGerador(0x16a0de57);
  const descricoes = ["Aço 2", "AÇO 10", "Areia", "areia", "Cimento"];

  for (let caso = 0; caso < 220; caso += 1) {
    const entrada = [
      material(`${caso}-zero`, {
        descricao: "Aço 0",
        n: 0,
        quantidadeMedia: 0,
        quantidadeMediana: 0,
        quantidadeModa: 0,
        taxaMediana: 0,
        custoMediana: 0,
      }),
      material(`${caso}-ausente`, {
        descricao: "Material ausente",
        quantidadeModa: null,
        taxaMediana: null,
        custoMediana: null,
      }),
      ...Array.from({ length: inteiro(gerar, 2, 24) }, (_, indice) => material(
        `${caso}-${indice}`,
        {
          descricao: descricoes[inteiro(gerar, 0, descricoes.length - 1)],
          n: inteiro(gerar, 0, 4),
          quantidadeMedia: inteiro(gerar, 0, 4),
          quantidadeMediana: inteiro(gerar, 0, 4),
          quantidadeModa: gerar() < 0.3 ? null : inteiro(gerar, 0, 4),
          taxaMediana: gerar() < 0.3 ? null : inteiro(gerar, 0, 4),
          custoMediana: gerar() < 0.3 ? null : inteiro(gerar, 0, 4),
        },
      )),
    ];
    const copia = structuredClone(entrada);
    const indicesOriginais = new Map(entrada.map(({ chave }, indice) => [chave, indice]));

    for (const coluna of COLUNAS) {
      for (const direcao of DIRECOES) {
        const resultado = ordenarMateriais(entrada, coluna, direcao);
        const valores = resultado.map((item) => valorDaColuna(item, coluna));
        const primeiroAusente = valores.findIndex((valor) => valor === null || valor === undefined);
        const preenchidos = primeiroAusente === -1 ? valores : valores.slice(0, primeiroAusente);

        assert.notStrictEqual(resultado, entrada);
        assert.deepEqual(entrada, copia);
        assert.deepEqual(
          resultado.map(({ chave }) => chave).toSorted(),
          entrada.map(({ chave }) => chave).toSorted(),
        );
        if (primeiroAusente !== -1) {
          assert.equal(
            valores.slice(primeiroAusente).every((valor) => valor === null || valor === undefined),
            true,
          );
        }

        for (let indice = 1; indice < preenchidos.length; indice += 1) {
          const comparacao = compararPreenchidos(preenchidos[indice - 1], preenchidos[indice]);
          assert.equal(direcao === "asc" ? comparacao <= 0 : comparacao >= 0, true);
        }

        for (let indice = 1; indice < resultado.length; indice += 1) {
          const anterior = valores[indice - 1];
          const atual = valores[indice];
          const ambosAusentes = (anterior === null || anterior === undefined)
            && (atual === null || atual === undefined);
          const empatados = ambosAusentes
            || (anterior !== null && anterior !== undefined
              && atual !== null && atual !== undefined
              && compararPreenchidos(anterior, atual) === 0);

          if (empatados) {
            assert.equal(
              indicesOriginais.get(resultado[indice - 1].chave)
                < indicesOriginais.get(resultado[indice].chave),
              true,
            );
          }
        }

        if (coluna !== "descricao") {
          const indiceZero = valores.indexOf(0);
          assert.notEqual(indiceZero, -1);
          if (primeiroAusente !== -1) assert.equal(indiceZero < primeiroAusente, true);
        }
      }
    }
  }
});
