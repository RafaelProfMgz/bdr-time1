import assert from "node:assert/strict";
import test from "node:test";
import {
  ehAtalhoDaPaleta,
  empresaParaConsulta,
  filtrarItensComando,
  normalizarBuscaComando,
} from "../lib/busca-comandos.ts";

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

function normalizarOracle(texto) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

function correspondeNoOracle(item, termo) {
  const termoNormalizado = normalizarOracle(termo).trim();
  if (termoNormalizado.length === 0) return true;
  const campos = item.tipo === "orcamento"
    ? [item.titulo, item.codigo]
    : [item.titulo];
  return campos.some((campo) =>
    campo !== undefined
    && normalizarOracle(campo).includes(termoNormalizado)
  );
}

test("normalização usa NFD, remove diacríticos e aplica caixa pt-BR", () => {
  assert.equal(
    normalizarBuscaComando("  ORÇAMENTO DE AÇO  "),
    "  orcamento de aco  ",
  );
});

test("busca encontra orçamento por título ou código e obra pelo nome", () => {
  const entrada = [
    {
      tipo: "orcamento",
      id: "orc-1",
      titulo: "Reforma do Pavilhão",
      codigo: "ORÇ-2026-Á12",
      href: "/orcamentos/orc-1",
    },
    {
      tipo: "obra",
      id: "7",
      titulo: "Edifício de Aço",
      href: "/obras/7",
    },
  ];

  assert.deepEqual(
    filtrarItensComando(entrada, "pavilhao").map(({ id }) => id),
    ["orc-1"],
  );
  assert.deepEqual(
    filtrarItensComando(entrada, "a12").map(({ id }) => id),
    ["orc-1"],
  );
  assert.deepEqual(
    filtrarItensComando(entrada, "EDIFICIO DE ACO").map(({ id }) => id),
    ["7"],
  );
});

test("busca vazia devolve cópia estável sem alterar a entrada", () => {
  const entrada = [
    {
      tipo: "orcamento",
      id: "primeiro",
      titulo: "Primeiro orçamento",
      codigo: "ORC-1",
      href: "/orcamentos/primeiro",
    },
    {
      tipo: "obra",
      id: "2",
      titulo: "Segunda obra",
      href: "/obras/2",
    },
  ];
  const copia = structuredClone(entrada);
  const resultado = filtrarItensComando(entrada, "  \n\t");

  assert.notStrictEqual(resultado, entrada);
  assert.deepEqual(resultado, entrada);
  assert.deepEqual(entrada, copia);
});

test("empresa só habilita consultas enquanto a paleta está aberta", () => {
  assert.equal(empresaParaConsulta(false, "empresa-1"), undefined);
  assert.equal(empresaParaConsulta(true, "empresa-1"), "empresa-1");
  assert.equal(empresaParaConsulta(true, undefined), undefined);
});

test("atalho reconhece somente Ctrl/Cmd+K e preserva Ctrl+B", () => {
  assert.equal(
    ehAtalhoDaPaleta({ key: "k", ctrlKey: true, metaKey: false }),
    true,
  );
  assert.equal(
    ehAtalhoDaPaleta({ key: "K", ctrlKey: false, metaKey: true }),
    true,
  );
  assert.equal(
    ehAtalhoDaPaleta({ key: "b", ctrlKey: true, metaKey: false }),
    false,
  );
  assert.equal(
    ehAtalhoDaPaleta({ key: "k", ctrlKey: false, metaKey: false }),
    false,
  );
  assert.equal(
    ehAtalhoDaPaleta({ key: "k", ctrlKey: true, metaKey: false, altKey: true }),
    false,
  );
});

// Feature: frontend-melhorias-ui-ux, Property 20: Busca de comandos é invariável a caixa e diacríticos.
// **Validates: Requirements 10.7, 10.12, 10.14**
test("Property 20: busca gerada é completa, correta, imutável e invariável", () => {
  const gerar = criarGerador(0x20c0a4d0);
  const alfabeto = "aceiou";

  for (let caso = 0; caso < 500; caso += 1) {
    const tamanho = inteiro(gerar, 1, 16);
    let termoBase = "";
    for (let indice = 0; indice < tamanho; indice += 1) {
      termoBase += alfabeto[inteiro(gerar, 0, alfabeto.length - 1)];
    }
    const variante = varianteComDiacriticosECaixa(termoBase, gerar);
    const entrada = [
      {
        tipo: "orcamento",
        id: `titulo-${caso}`,
        titulo: `${variante} projeto`,
        codigo: `ZZZ-${caso}`,
        href: `/orcamentos/titulo-${caso}`,
      },
      {
        tipo: "orcamento",
        id: `codigo-${caso}`,
        titulo: "Zzzz",
        codigo: `ORC-${variante}`,
        href: `/orcamentos/codigo-${caso}`,
      },
      {
        tipo: "obra",
        id: `obra-${caso}`,
        titulo: `Obra ${variante}`,
        href: `/obras/${caso}`,
      },
      {
        tipo: "obra",
        id: `controle-${caso}`,
        titulo: "Zzzz",
        href: `/obras/controle-${caso}`,
      },
    ];
    const copia = structuredClone(entrada);
    const esperado = entrada
      .filter((item) => correspondeNoOracle(item, termoBase))
      .map(({ id }) => id);
    const porBase = filtrarItensComando(entrada, termoBase);
    const porVariante = filtrarItensComando(entrada, variante);

    assert.deepEqual(porBase.map(({ id }) => id), esperado);
    assert.deepEqual(porVariante.map(({ id }) => id), esperado);
    assert.equal(
      porVariante.every((item) => correspondeNoOracle(item, variante)),
      true,
    );
    assert.deepEqual(entrada, copia);
  }
});

// Feature: frontend-melhorias-ui-ux, Property 21: Paleta fechada não consulta dados.
// **Validates: Requirements 10.8**
test("Property 21: renderizações fechadas não habilitam endpoints e abrir habilita ambos", () => {
  const gerar = criarGerador(0x21fe6ada);

  for (let caso = 0; caso < 500; caso += 1) {
    const empresaId = `empresa-ficticia-${caso}-${inteiro(gerar, 1, 9999)}`;
    const renderizacoesFechadas = inteiro(gerar, 1, 50);

    for (let renderizacao = 0; renderizacao < renderizacoesFechadas; renderizacao += 1) {
      assert.equal(empresaParaConsulta(false, empresaId), undefined);
    }

    const empresasDosEndpointsAoAbrir = [
      "/orcamentos?limite=500",
      "/referencias",
    ].map(() => empresaParaConsulta(true, empresaId));

    assert.deepEqual(empresasDosEndpointsAoAbrir, [empresaId, empresaId]);
  }
});
