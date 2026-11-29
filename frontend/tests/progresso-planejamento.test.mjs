import assert from "node:assert/strict";
import test from "node:test";
import {
  ORDEM_ETAPAS,
  ROTULOS_ETAPAS,
  ehErroDeCancelamento,
  estadoAposCancelamento,
  executarPlanejamentoComProgresso,
  mapearComProgresso,
  podeIniciarExecucao,
} from "../lib/progresso-planejamento.ts";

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

function embaralhar(valores, gerar) {
  const resultado = [...valores];
  for (let indice = resultado.length - 1; indice > 0; indice -= 1) {
    const outro = inteiro(gerar, 0, indice);
    [resultado[indice], resultado[outro]] = [resultado[outro], resultado[indice]];
  }
  return resultado;
}

function etapasDistintas(progressos) {
  return progressos
    .map(({ etapa }) => etapa)
    .filter((etapa, indice, etapas) => indice === 0 || etapa !== etapas[indice - 1]);
}

test("ordem e rótulos contêm as quatro etapas do Planejar", () => {
  assert.deepEqual(ORDEM_ETAPAS, [
    "lendo-pedido",
    "buscando-acervo",
    "comparando",
    "carregando-materiais",
  ]);
  assert.deepEqual(
    ORDEM_ETAPAS.map((etapa) => ROTULOS_ETAPAS[etapa]),
    ["Lendo o pedido", "Buscando no acervo", "Comparando obras", "Carregando materiais"],
  );
});

// Feature: frontend-melhorias-ui-ux, Property 7: Uma execução ocupada exclui envios concorrentes.
// **Validates: Requirements 3.1, 3.3, 3.4**
test("Property 7: somente o primeiro de vários acionamentos concorrentes é admitido", () => {
  const gerar = criarGerador(0x7a11ce55);

  for (let caso = 0; caso < 500; caso += 1) {
    const acionamentos = inteiro(gerar, 1, 100);
    let ocupado = false;
    let admitidos = 0;

    for (let acionamento = 0; acionamento < acionamentos; acionamento += 1) {
      if (podeIniciarExecucao(ocupado)) {
        admitidos += 1;
        ocupado = true;
      }
    }

    assert.equal(admitidos, 1, `${acionamentos} acionamentos admitiram ${admitidos} execuções`);
    assert.equal(podeIniciarExecucao(true), false);
  }
});

// Feature: frontend-melhorias-ui-ux, Property 8: As etapas mantêm a ordem causal.
// **Validates: Requirements 3.6, 3.10, 3.22**
test("Property 8: a API simulada sempre emite as etapas na ordem causal", async () => {
  const gerar = criarGerador(0x8ca05a1);

  for (let caso = 0; caso < 150; caso += 1) {
    const quantidade = inteiro(gerar, 0, 45);
    const acervo = Array.from({ length: quantidade }, (_, indice) => ({ id: `obra-${indice}` }));
    const progressos = [];

    const resultado = await executarPlanejamentoComProgresso(
      {
        lerPedido: async () => ({ texto: `Pedido fictício ${caso}` }),
        buscarAcervo: async () => acervo,
        comparar: async (_pedido, obras) => obras,
        carregarMaterial: async (obra) => ({ obraId: obra.id }),
        limiteDetalhes: 30,
      },
      (progresso) => progressos.push(progresso),
    );

    assert.deepEqual(etapasDistintas(progressos), ORDEM_ETAPAS);
    assert.deepEqual(
      progressos.filter(({ etapa }) => etapa === "buscando-acervo").map(({ obras }) => obras),
      [null, quantidade],
    );
    assert.equal(resultado.obras.length, quantidade);
    assert.equal(resultado.detalhes.length, Math.min(quantidade, 30));
  }
});

// Feature: frontend-melhorias-ui-ux, Property 9: O progresso de materiais é monotônico e completo.
// **Validates: Requirements 3.7, 3.22**
test("Property 9: conclusões fora de ordem mantêm contagem e ordem das entradas", async () => {
  const gerar = criarGerador(0x9f09e550);

  for (let caso = 0; caso < 140; caso += 1) {
    const total = caso < 31 ? caso : inteiro(gerar, 0, 30);
    const itens = Array.from({ length: total }, (_, indice) => `entrada-${indice}`);
    const resolver = [];
    const contagens = [];

    const execucao = mapearComProgresso(
      itens,
      (item, indice) => new Promise((resolve) => {
        resolver[indice] = () => resolve(`resultado-${item}`);
      }),
      (concluidas, quantidade) => contagens.push([concluidas, quantidade]),
    );

    for (const indice of embaralhar(
      Array.from({ length: total }, (_, posicao) => posicao),
      gerar,
    )) {
      resolver[indice]();
      await Promise.resolve();
    }

    const resultados = await execucao;
    assert.deepEqual(
      contagens,
      Array.from({ length: total + 1 }, (_, concluidas) => [concluidas, total]),
    );
    assert.deepEqual(resultados, itens.map((item) => `resultado-${item}`));
  }
});

// Feature: frontend-melhorias-ui-ux, Property 10: Cancelamento é silencioso e reversível.
// **Validates: Requirements 3.8, 3.9, 3.18, 3.19, 3.20**
test("Property 10: cancelar volta ao vazio, preserva o texto e reconhece AbortError", () => {
  const gerar = criarGerador(0x10ab07a);
  const alfabeto = " abcdefghijklmnopqrstuvwxyzáéíóú0123456789\n";

  for (let caso = 0; caso < 300; caso += 1) {
    const tamanho = inteiro(gerar, 0, 200);
    let texto = "";
    for (let indice = 0; indice < tamanho; indice += 1) {
      texto += alfabeto[inteiro(gerar, 0, alfabeto.length - 1)];
    }

    assert.deepEqual(estadoAposCancelamento(texto), {
      tipo: "vazio",
      textoDoPedido: texto,
    });
    assert.equal(ehErroDeCancelamento({ name: "AbortError" }), true);
    assert.equal(ehErroDeCancelamento(new Error("falha"), true), true);
    assert.equal(ehErroDeCancelamento(new Error("falha")), false);
  }
});
