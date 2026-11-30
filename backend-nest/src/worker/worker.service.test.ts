import assert from "node:assert/strict";
import test from "node:test";
import { FilaFalsa, mensagem } from "./fila-falsa";
import { WorkerService } from "./worker.service";
import { workerAtivo } from "./worker.config";

test("o serviço consome ao subir e para ao encerrar, apagando a mensagem em andamento", async () => {
  const processar = mensagem({ tipo: "processar_documento", payload: { documento_id: "d-9" } });
  let comecou!: () => void;
  const iniciou = new Promise<void>((resolve) => { comecou = resolve; });
  const fila = new FilaFalsa([async () => { comecou(); return [processar]; }]);
  const servico = new WorkerService(fila, 1);
  servico.onApplicationBootstrap();
  await iniciou;
  await servico.beforeApplicationShutdown();
  assert.deepEqual(fila.apagadas, ["r1"]);
  assert.equal(fila.recebimentos, 1);
});

test("mensagem inválida não é apagada e vai para a DLQ pela política da fila", async () => {
  const fila = new FilaFalsa([[mensagem("não é json")]]);
  const servico = new WorkerService(fila, 1);
  servico.onApplicationBootstrap();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await servico.beforeApplicationShutdown();
  assert.deepEqual(fila.apagadas, []);
});

test("o worker vem desligado por padrão e só liga com true", () => {
  assert.equal(workerAtivo({}), false);
  assert.equal(workerAtivo({ WORKER_NEST_ATIVO: "" }), false);
  assert.equal(workerAtivo({ WORKER_NEST_ATIVO: "false" }), false);
  assert.equal(workerAtivo({ WORKER_NEST_ATIVO: " TRUE " }), true);
  assert.throws(() => workerAtivo({ WORKER_NEST_ATIVO: "1" }), /true ou false/);
  assert.throws(() => workerAtivo({ WORKER_NEST_ATIVO: "sim" }));
});
