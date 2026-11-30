import assert from "node:assert/strict";
import test from "node:test";
import {
  CreateQueueCommand, DeleteQueueCommand, GetQueueAttributesCommand, SendMessageCommand, SQSClient,
} from "@aws-sdk/client-sqs";
import { Consumidor } from "./consumidor";
import { FilaSqs } from "./fila";
import { criarHandlers, processarMensagem } from "./mensagem";

const endpoint = process.env.TRACO_WORKER_SQS_TESTE_ENDPOINT;

test("com o ElasticMQ: sucesso apaga a mensagem e a falha vai para a DLQ após maxReceiveCount",
  { skip: endpoint ? false : "defina TRACO_WORKER_SQS_TESTE_ENDPOINT para rodar com o ElasticMQ" },
  async () => {
    const sqs = new SQSClient({
      region: "us-east-1", endpoint,
      credentials: { accessKeyId: "teste", secretAccessKey: "teste" },
    });
    const sufixo = `${Date.now()}-${process.pid}`;
    const dlq = await sqs.send(new CreateQueueCommand({ QueueName: `teste-worker-dlq-${sufixo}` }));
    const dlqArn = (await sqs.send(new GetQueueAttributesCommand({
      QueueUrl: dlq.QueueUrl, AttributeNames: ["QueueArn"],
    }))).Attributes?.QueueArn;
    const fila = await sqs.send(new CreateQueueCommand({
      QueueName: `teste-worker-${sufixo}`,
      Attributes: {
        VisibilityTimeout: "1",
        RedrivePolicy: JSON.stringify({ deadLetterTargetArn: dlqArn, maxReceiveCount: "2" }),
      },
    }));
    const contar = async (url: string) => {
      const atributos = (await sqs.send(new GetQueueAttributesCommand({
        QueueUrl: url, AttributeNames: ["All"],
      }))).Attributes ?? {};
      return Number(atributos.ApproximateNumberOfMessages) + Number(atributos.ApproximateNumberOfMessagesNotVisible);
    };
    try {
      for (const corpo of [
        JSON.stringify({ tipo: "processar_documento", payload: { documento_id: "d-1" } }),
        JSON.stringify({ tipo: "desconhecido", payload: {} }),
      ]) await sqs.send(new SendMessageCommand({ QueueUrl: fila.QueueUrl, MessageBody: corpo }));

      const registros: string[] = [];
      const erros: string[] = [];
      const handlers = criarHandlers((texto) => registros.push(texto));
      const consumidor = new Consumidor(
        new FilaSqs(sqs, fila.QueueUrl!, 1),
        (corpo) => processarMensagem(corpo, handlers),
        { log: () => {}, error: (texto) => erros.push(texto) },
        100,
      );
      const laco = consumidor.executar();
      const limite = Date.now() + 15_000;
      while (Date.now() < limite && (await contar(dlq.QueueUrl!)) < 1) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      consumidor.parar();
      await laco;

      assert.equal(await contar(dlq.QueueUrl!), 1);
      assert.equal(await contar(fila.QueueUrl!), 0);
      assert.deepEqual(registros, ["Documento recebido para extração: d-1"]);
      assert.ok(erros.length >= 2);
    } finally {
      await sqs.send(new DeleteQueueCommand({ QueueUrl: fila.QueueUrl }));
      await sqs.send(new DeleteQueueCommand({ QueueUrl: dlq.QueueUrl }));
      sqs.destroy();
    }
  });
