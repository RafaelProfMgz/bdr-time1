import assert from "node:assert/strict";
import test from "node:test";
import { Consumidor } from "./consumidor";
import { FilaFalsa, mensagem } from "./fila-falsa";
import { criarHandlers, processarMensagem } from "./mensagem";

function log() {
  const erros: string[] = [];
  return { erros, log: { log: () => {}, error: (texto: string) => erros.push(texto) } };
}

test("apaga a mensagem só depois do sucesso do handler", async () => {
  const eventos: string[] = [];
  const fila = new FilaFalsa([[mensagem("a")]], () => consumidor.parar());
  const apagar = fila.apagar.bind(fila);
  fila.apagar = async (recibo) => { eventos.push("apagou"); await apagar(recibo); };
  const consumidor = new Consumidor(fila, async () => { eventos.push("processou"); }, log().log);
  await consumidor.executar();
  assert.deepEqual(eventos, ["processou", "apagou"]);
  assert.deepEqual(fila.apagadas, ["r1"]);
});

test("falha do handler não apaga e o consumo continua", async () => {
  const { erros, log: registro } = log();
  const fila = new FilaFalsa([[mensagem("ruim", "r1", "m1")], [mensagem("boa", "r2", "m2")]], () => consumidor.parar());
  const consumidor = new Consumidor(fila, async (corpo) => {
    if (corpo === "ruim") throw new Error("quebrou");
  }, registro);
  await consumidor.executar();
  assert.deepEqual(fila.apagadas, ["r2"]);
  assert.equal(erros.length, 1);
  assert.match(erros[0], /m1.*falha_no_handler/);
});

test("reentrega: a mensagem que falhou é processada de novo e então apagada", async () => {
  let tentativas = 0;
  const efeitos: string[] = [];
  const fila = new FilaFalsa([[mensagem("x")], [mensagem("x")]], () => consumidor.parar());
  const consumidor = new Consumidor(fila, async (corpo) => {
    tentativas += 1;
    if (tentativas === 1) throw new Error("transitório");
    efeitos.push(corpo);
  }, log().log);
  await consumidor.executar();
  assert.equal(tentativas, 2);
  assert.deepEqual(efeitos, ["x"]);
  assert.deepEqual(fila.apagadas, ["r1"]);
});

test("falha ao apagar é registrada e a reentrega repete o efeito", async () => {
  const { erros, log: registro } = log();
  const efeitos: string[] = [];
  const fila = new FilaFalsa([[mensagem("x")], [mensagem("x")]], () => consumidor.parar());
  let apagou = 0;
  const apagar = fila.apagar.bind(fila);
  fila.apagar = async (recibo) => {
    if (++apagou === 1) throw new Error("rede");
    await apagar(recibo);
  };
  const consumidor = new Consumidor(fila, async (corpo) => { efeitos.push(corpo); }, registro);
  await consumidor.executar();
  assert.deepEqual(efeitos, ["x", "x"]);
  assert.deepEqual(fila.apagadas, ["r1"]);
  assert.match(erros[0], /apagar/);
});

test("erro ao buscar mensagens espera e tenta de novo", async () => {
  const { erros, log: registro } = log();
  const fila = new FilaFalsa([new Error("fora do ar"), [mensagem("a")]], () => consumidor.parar());
  const consumidor = new Consumidor(fila, async () => {}, registro, 1);
  await consumidor.executar();
  assert.deepEqual(fila.apagadas, ["r1"]);
  assert.match(erros[0], /buscar.*fora do ar/);
});

test("encerramento no meio termina a mensagem em andamento e não busca outra", async () => {
  let liberar!: () => void;
  const emAndamento = new Promise<void>((resolve) => { liberar = resolve; });
  let iniciou!: () => void;
  const comecou = new Promise<void>((resolve) => { iniciou = resolve; });
  const fila = new FilaFalsa([[mensagem("lenta")], [mensagem("nunca")]]);
  const consumidor = new Consumidor(fila, async () => { iniciou(); await emAndamento; }, log().log);
  const laco = consumidor.executar();
  await comecou;
  consumidor.parar();
  let terminou = false;
  void laco.then(() => { terminou = true; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(terminou, false);
  liberar();
  await laco;
  assert.deepEqual(fila.apagadas, ["r1"]);
  assert.equal(fila.recebimentos, 1);
});

test("encerramento durante a espera após erro acorda o laço na hora", async () => {
  const fila = new FilaFalsa([new Error("fora do ar")]);
  const consumidor = new Consumidor(fila, async () => {}, log().log, 60_000);
  const laco = consumidor.executar();
  await new Promise((resolve) => setImmediate(resolve));
  consumidor.parar();
  await laco;
  assert.equal(fila.recebimentos, 1);
});

test("corpo inválido não vaza o conteúdo em log nem em erro", async () => {
  const marcador = "MARCADOR-SECRETO-9f3a";
  const corpos = [
    `{"tipo":"processar_documento","${marcador}":`,
    `${marcador}`,
    JSON.stringify({ tipo: marcador, payload: {} }),
    JSON.stringify({ tipo: 5, extra: marcador }),
    JSON.stringify({ tipo: "processar_documento", payload: [marcador] }),
    JSON.stringify([marcador]),
  ];
  const saidas: string[] = [];
  const handlers = criarHandlers((texto) => saidas.push(texto));
  for (const corpo of corpos) {
    await processarMensagem(corpo, handlers).catch((erro: unknown) => {
      assert.ok(erro instanceof Error);
      saidas.push(erro.message, String(erro), erro.stack ?? "");
      assert.ok(erro.cause === undefined);
    });
  }
  const logs: string[] = [];
  const fila = new FilaFalsa([corpos.map((corpo, i) => mensagem(corpo, `r${i}`, `m${i}`))], () => consumidor.parar());
  const consumidor = new Consumidor(fila, (corpo) => processarMensagem(corpo, handlers), {
    log: (texto) => logs.push(texto),
    error: (texto) => logs.push(texto),
  });
  await consumidor.executar();
  assert.equal(logs.length, corpos.length);
  assert.deepEqual(fila.apagadas, []);
  for (const saida of [...saidas, ...logs]) assert.ok(!saida.includes(marcador), saida);
  assert.match(logs[0], /^Falha ao processar mensagem m0 \(corpo de \d+ bytes\): mensagem_invalida$/);
  assert.match(logs[2], /: tipo_desconhecido$/);
});
