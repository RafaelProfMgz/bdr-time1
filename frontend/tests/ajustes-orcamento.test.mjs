import assert from "node:assert/strict";
import test from "node:test";
import {
  AJUSTE_PADRAO,
  diferencaMateriais,
  temAlteracoesNaoSalvas,
} from "../lib/ajustes-orcamento.ts";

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

function material(chave) {
  return { chave, descricao: `Material fictício ${chave}` };
}

function chaves(materiais) {
  return materiais.map(({ chave }) => chave);
}

test("diferencaMateriais identifica materiais novos", () => {
  const resultado = diferencaMateriais([material("a")], [material("a"), material("b")]);
  assert.deepEqual(chaves(resultado.novos), ["b"]);
  assert.deepEqual(resultado.removidos, []);
});

test("diferencaMateriais identifica materiais removidos", () => {
  const resultado = diferencaMateriais([material("a"), material("b")], [material("b")]);
  assert.deepEqual(resultado.novos, []);
  assert.deepEqual(chaves(resultado.removidos), ["a"]);
});

test("diferencaMateriais não relata mudança para listas iguais", () => {
  const resultado = diferencaMateriais([material("a"), material("b")], [material("a"), material("b")]);
  assert.deepEqual(resultado, { novos: [], removidos: [] });
});

// Feature: frontend-melhorias-ui-ux, Property 12: Diferença de materiais é diferença de conjuntos.
// **Validates: Requirements 4.7, 4.8, 4.21**
test("Property 12: diferenças geradas são exatas, disjuntas e não mutam as listas", () => {
  const gerar = criarGerador(0x12d1fe5a);

  for (let caso = 0; caso < 500; caso += 1) {
    const universo = Array.from(
      { length: inteiro(gerar, 0, 50) },
      (_, indice) => material(`material-${caso}-${indice}`),
    );
    const anteriores = universo.filter(() => gerar() >= 0.5);
    const atuais = universo.filter(() => gerar() >= 0.5);
    const copiaAnteriores = structuredClone(anteriores);
    const copiaAtuais = structuredClone(atuais);

    const resultado = diferencaMateriais(anteriores, atuais);
    const conjuntoAnterior = new Set(chaves(anteriores));
    const conjuntoAtual = new Set(chaves(atuais));
    const novosEsperados = atuais.filter(({ chave }) => !conjuntoAnterior.has(chave));
    const removidosEsperados = anteriores.filter(({ chave }) => !conjuntoAtual.has(chave));
    const novos = new Set(chaves(resultado.novos));
    const removidos = new Set(chaves(resultado.removidos));

    assert.deepEqual(resultado.novos, novosEsperados);
    assert.deepEqual(resultado.removidos, removidosEsperados);
    assert.equal(resultado.novos.every(({ chave }) => !removidos.has(chave)), true);
    assert.equal(resultado.removidos.every(({ chave }) => !novos.has(chave)), true);
    assert.deepEqual(anteriores, copiaAnteriores);
    assert.deepEqual(atuais, copiaAtuais);
  }
});

test("temAlteracoesNaoSalvas ignora ajustes semanticamente padrão", () => {
  assert.equal(temAlteracoesNaoSalvas({}, "Orçamento inicial", "Orçamento inicial"), false);
  assert.equal(
    temAlteracoesNaoSalvas({ material: { ...AJUSTE_PADRAO } }, "Orçamento inicial", "Orçamento inicial"),
    false,
  );
});

test("temAlteracoesNaoSalvas detecta cada tipo de edição", () => {
  const nome = "Orçamento inicial";
  const alteracoes = [
    { ...AJUSTE_PADRAO, incluir: false },
    { ...AJUSTE_PADRAO, estQtd: "media" },
    { ...AJUSTE_PADRAO, estCusto: "moda" },
    { ...AJUSTE_PADRAO, qtdTexto: "12,5" },
    { ...AJUSTE_PADRAO, custoTexto: "0" },
  ];

  for (const ajuste of alteracoes) {
    assert.equal(temAlteracoesNaoSalvas({ material: ajuste }, nome, nome), true);
  }
  assert.equal(temAlteracoesNaoSalvas({}, `${nome} revisado`, nome), true);
});

// Feature: frontend-melhorias-ui-ux, Property 13: Estado sujo corresponde a uma alteração semântica.
// **Validates: Requirements 4.17, 4.18, 4.22**
test("Property 13: qualquer dimensão alterada suja e todo mapa padrão permanece limpo", () => {
  const gerar = criarGerador(0x13d17e57);
  const alteracoes = [
    { incluir: false },
    { estQtd: "media" },
    { estCusto: "moda" },
    { qtdTexto: "" },
    { custoTexto: "123,45" },
  ];

  for (let caso = 0; caso < 400; caso += 1) {
    const nomeInicial = `Orçamento fictício ${inteiro(gerar, 0, 100_000)}`;
    const quantidade = inteiro(gerar, 0, 20);
    const ajustesPadrao = Object.fromEntries(
      Array.from({ length: quantidade }, (_, indice) => [
        `material-${indice}`,
        { ...AJUSTE_PADRAO },
      ]),
    );

    assert.equal(temAlteracoesNaoSalvas(ajustesPadrao, nomeInicial, nomeInicial), false);
    assert.equal(temAlteracoesNaoSalvas(ajustesPadrao, `${nomeInicial} alterado`, nomeInicial), true);

    for (const alteracao of alteracoes) {
      const chave = `alterado-${inteiro(gerar, 0, 100_000)}`;
      const ajustesAlterados = {
        ...ajustesPadrao,
        [chave]: { ...AJUSTE_PADRAO, ...alteracao },
      };
      assert.equal(temAlteracoesNaoSalvas(ajustesAlterados, nomeInicial, nomeInicial), true);
    }
  }
});
