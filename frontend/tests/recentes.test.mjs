import assert from "node:assert/strict";
import test from "node:test";
import {
  obrasRecentes,
  orcamentosVisiveis,
  ultimosPorData,
} from "../lib/recentes.ts";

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

function dataValida(valor) {
  const instante = Date.parse(valor);
  return Number.isFinite(instante) ? instante : null;
}

function anoValido(valor) {
  return Number.isInteger(valor) && valor > 0 ? valor : null;
}

function semTotal(item) {
  return Object.fromEntries(Object.entries(item).filter(([chave]) => chave !== "total"));
}

test("seleções recentes são estáveis, limitadas e não alteram as entradas", () => {
  const orcamentos = [
    { id: "antigo", criado_em: "2024-01-10T10:00:00.000Z" },
    { id: "novo-1", criado_em: "2025-05-10T10:00:00.000Z" },
    { id: "novo-2", criado_em: "2025-05-10T10:00:00.000Z" },
    { id: "invalido", criado_em: "data-inválida" },
  ];
  const obras = [
    { id: "sem-ano", ano: null },
    { id: "recente-1", ano: 2025 },
    { id: "recente-2", ano: 2025 },
    { id: "antiga", ano: 2020 },
  ];

  assert.deepEqual(ultimosPorData(orcamentos, 3).map(({ id }) => id), ["novo-1", "novo-2", "antigo"]);
  assert.deepEqual(obrasRecentes(obras, 3).map(({ id }) => id), ["recente-1", "recente-2", "antiga"]);
  assert.deepEqual(orcamentos.map(({ id }) => id), ["antigo", "novo-1", "novo-2", "invalido"]);
  assert.deepEqual(obras.map(({ id }) => id), ["sem-ano", "recente-1", "recente-2", "antiga"]);
});

test("limite zero produz listas vazias sem reutilizar a entrada", () => {
  const orcamentos = [{ id: "orc-1", criado_em: "2025-01-01T00:00:00.000Z" }];
  const obras = [{ id: "obra-1", ano: 2025 }];
  const selecionados = ultimosPorData(orcamentos, 0);
  const selecionadas = obrasRecentes(obras, 0);

  assert.deepEqual(selecionados, []);
  assert.deepEqual(selecionadas, []);
  assert.notStrictEqual(selecionados, orcamentos);
  assert.notStrictEqual(selecionadas, obras);
});

test("projeção de orçamento remove a propriedade total quando não há permissão", () => {
  const entrada = [{ id: "orc-1", titulo: "Orçamento fictício", total: "123.45" }];
  const semPermissao = orcamentosVisiveis(entrada, false);
  const comPermissao = orcamentosVisiveis(entrada, true);

  assert.deepEqual(semPermissao, [{ id: "orc-1", titulo: "Orçamento fictício" }]);
  assert.equal("total" in semPermissao[0], false);
  assert.deepEqual(comPermissao, entrada);
  assert.notStrictEqual(comPermissao[0], entrada[0]);
  assert.deepEqual(entrada, [{ id: "orc-1", titulo: "Orçamento fictício", total: "123.45" }]);
});

// Feature: frontend-melhorias-ui-ux, Property 17: Seleção de orçamentos recentes é limitada e correta.
// **Validates: Requirements 6.4, 6.12, 6.14**
test("Property 17: qualquer seleção de orçamentos respeita limite, pertinência, datas e imutabilidade", () => {
  const gerar = criarGerador(0x17da7a50);
  const datasInvalidas = ["", "não-é-data", "2025-13-40", "data ausente"];

  for (let caso = 0; caso < 500; caso += 1) {
    const entrada = Array.from({ length: inteiro(gerar, 0, 40) }, (_, indice) => {
      const usarDataValida = gerar() >= 0.25;
      const criadoEm = usarDataValida
        ? new Date(Date.UTC(
            inteiro(gerar, 2018, 2028),
            inteiro(gerar, 0, 11),
            inteiro(gerar, 1, 28),
            inteiro(gerar, 0, 3),
          )).toISOString()
        : datasInvalidas[inteiro(gerar, 0, datasInvalidas.length - 1)];
      return { id: `${caso}-${indice}`, criado_em: criadoEm, marcador: indice };
    });
    const copia = structuredClone(entrada);
    const limite = inteiro(gerar, 0, 25);
    const resultado = ultimosPorData(entrada, limite);
    const indicesOriginais = new Map(entrada.map(({ id }, indice) => [id, indice]));

    assert.equal(resultado.length, Math.min(limite, entrada.length));
    assert.equal(resultado.every((item) => entrada.includes(item)), true);
    assert.deepEqual(entrada, copia);

    let encontrouInvalida = false;
    for (let indice = 0; indice < resultado.length; indice += 1) {
      const instante = dataValida(resultado[indice].criado_em);
      if (instante === null) encontrouInvalida = true;
      else assert.equal(encontrouInvalida, false, "uma data válida apareceu depois de uma inválida");

      if (indice === 0) continue;
      const anterior = dataValida(resultado[indice - 1].criado_em);
      const atual = instante;
      if (anterior !== null && atual !== null) assert.equal(anterior >= atual, true);

      if ((anterior === null && atual === null) || anterior === atual) {
        assert.equal(
          indicesOriginais.get(resultado[indice - 1].id) < indicesOriginais.get(resultado[indice].id),
          true,
        );
      }
    }
  }
});

// Feature: frontend-melhorias-ui-ux, Property 18: Seleção de obras recentes é limitada e correta.
// **Validates: Requirements 6.6, 6.12**
test("Property 18: qualquer seleção de obras respeita limite, anos decrescentes e ausentes no fim", () => {
  const gerar = criarGerador(0x18ab05a5);
  const anosInvalidos = [null, Number.NaN, Number.POSITIVE_INFINITY, 0, -1];

  for (let caso = 0; caso < 500; caso += 1) {
    const entrada = Array.from({ length: inteiro(gerar, 0, 40) }, (_, indice) => ({
      id: `${caso}-${indice}`,
      ano: gerar() < 0.3
        ? anosInvalidos[inteiro(gerar, 0, anosInvalidos.length - 1)]
        : inteiro(gerar, 1990, 2030),
      marcador: indice,
    }));
    const copia = structuredClone(entrada);
    const limite = inteiro(gerar, 0, 20);
    const resultado = obrasRecentes(entrada, limite);
    const indicesOriginais = new Map(entrada.map(({ id }, indice) => [id, indice]));

    assert.equal(resultado.length, Math.min(limite, entrada.length));
    assert.equal(resultado.every((item) => entrada.includes(item)), true);
    assert.deepEqual(entrada, copia);

    let encontrouAusente = false;
    for (let indice = 0; indice < resultado.length; indice += 1) {
      const ano = anoValido(resultado[indice].ano);
      if (ano === null) encontrouAusente = true;
      else assert.equal(encontrouAusente, false, "um ano válido apareceu depois de um ausente");

      if (indice === 0) continue;
      const anterior = anoValido(resultado[indice - 1].ano);
      const atual = ano;
      if (anterior !== null && atual !== null) assert.equal(anterior >= atual, true);

      if ((anterior === null && atual === null) || anterior === atual) {
        assert.equal(
          indicesOriginais.get(resultado[indice - 1].id) < indicesOriginais.get(resultado[indice].id),
          true,
        );
      }
    }
  }
});

// Feature: frontend-melhorias-ui-ux, Property 19: Totais nunca vazam sem permissão.
// **Validates: Requirements 6.10**
test("Property 19: qualquer total é removido por completo do modelo visual sem permissão", () => {
  const gerar = criarGerador(0x19f0a1a5);
  const totais = [null, 0, -1, "0.00", "999999.99", false, { valor: 10 }, [1, 2, 3]];

  for (let caso = 0; caso < 500; caso += 1) {
    const entrada = Array.from({ length: inteiro(gerar, 1, 30) }, (_, indice) => ({
      id: `${caso}-${indice}`,
      codigo: `ORC-${caso}-${indice}`,
      total: structuredClone(totais[inteiro(gerar, 0, totais.length - 1)]),
      metadados: { ficticio: true, ordem: indice },
    }));
    const copia = structuredClone(entrada);
    const resultado = orcamentosVisiveis(entrada, false);

    assert.equal(resultado.length, entrada.length);
    for (let indice = 0; indice < resultado.length; indice += 1) {
      assert.equal(Object.hasOwn(resultado[indice], "total"), false);
      assert.equal("total" in resultado[indice], false);
      assert.deepEqual(resultado[indice], semTotal(entrada[indice]));
      assert.notStrictEqual(resultado[indice], entrada[indice]);
    }
    assert.deepEqual(entrada, copia);
  }
});
