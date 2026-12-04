import assert from "node:assert/strict";
import { test } from "node:test";
import type { CloudWatchClient } from "@aws-sdk/client-cloudwatch";
import type { CostExplorerClient } from "@aws-sdk/client-cost-explorer";
import type { S3Client } from "@aws-sdk/client-s3";
import type { SQSClient } from "@aws-sdk/client-sqs";
import { metricasMonitoradas } from "../domain/admin";
import { CloudWatchMetricas } from "./cloudwatch";
import { CostExplorerCustos, expressaoDoFiltro } from "./cost-explorer";
import { SondasDeSaude } from "./sondas";

type Comando = { constructor: { name: string }; input: Record<string, unknown> };

function clienteFalso<T>(responder: (comando: Comando) => unknown) {
  const comandos: Comando[] = [];
  return {
    comandos,
    cliente: { send: async (comando: Comando) => { comandos.push(comando); return responder(comando); }, destroy() {} } as unknown as T,
  };
}

test("Cost Explorer: pagina, filtra por serviço e lê o custo por dia e serviço", async () => {
  const { cliente, comandos } = clienteFalso<CostExplorerClient>((c) => (c.input.NextPageToken
    ? { ResultsByTime: [{ TimePeriod: { Start: "2026-12-02" }, Estimated: true,
      Groups: [{ Keys: ["Amazon Bedrock"], Metrics: { UnblendedCost: { Amount: "0.7", Unit: "USD" } } }] }] }
    : { NextPageToken: "p2", ResultsByTime: [{ TimePeriod: { Start: "2026-12-01" },
      Groups: [{ Keys: ["Amazon Bedrock"], Metrics: { UnblendedCost: { Amount: "1.25", Unit: "USD" } } }, { Keys: [] }] }] }));
  const linhas = await new CostExplorerCustos(cliente).diario("2026-12-01", "2026-12-03", { servicos: ["Amazon Bedrock"], regioes: [] });
  assert.deepEqual(linhas, [
    { data: "2026-12-01", servico: "Amazon Bedrock", valor: "1.25", moeda: "USD", estimado: false },
    { data: "2026-12-02", servico: "Amazon Bedrock", valor: "0.7", moeda: "USD", estimado: true },
  ]);
  assert.equal(comandos.length, 2);
  assert.deepEqual(comandos[0].input.Filter, { And: [
    { Dimensions: { Key: "SERVICE", Values: ["Amazon Bedrock"] } },
    { Dimensions: { Key: "RECORD_TYPE", Values: ["Usage"] } },
  ] });
  assert.deepEqual(comandos[0].input.TimePeriod, { Start: "2026-12-01", End: "2026-12-03" });
});

test("CloudWatch: uma chamada por região e janela, séries em ordem e sem pontos vazios", async () => {
  const metricas = metricasMonitoradas({ bucket: "b", modeloBedrock: "m", fila: "f" });
  const aws = clienteFalso<CloudWatchClient>((c) => {
    const consultas = c.input.MetricDataQueries as { Id: string }[];
    return { MetricDataResults: consultas.map(({ Id }) => ({ Id,
      Timestamps: [new Date("2026-12-04T11:00:00Z"), new Date("2026-12-04T10:00:00Z")], Values: [2, 1] })) };
  });
  const bedrock = clienteFalso<CloudWatchClient>(() => ({ MetricDataResults: [{ Id: "m0", Timestamps: [], Values: [] }] }));
  const series = await new CloudWatchMetricas({ aws: aws.cliente, bedrock: bedrock.cliente })
    .consultar(metricas, new Date("2026-12-04T12:00:00Z"));

  assert.equal(aws.comandos.length, 2, "janela de 24 h e janela de 7 dias");
  assert.equal(bedrock.comandos.length, 1);
  assert.deepEqual(series.get("fila_enviadas"), [
    { instante: "2026-12-04T10:00:00.000Z", valor: 1 }, { instante: "2026-12-04T11:00:00.000Z", valor: 2 },
  ]);
  assert.deepEqual(series.get("bedrock_chamadas"), []);
  const janela = aws.comandos.find((c) => (c.input.MetricDataQueries as unknown[]).length === 2)!;
  assert.equal((janela.input.StartTime as Date).toISOString(), "2026-11-27T12:00:00.000Z");
});

test("sondas: não configurado, falha sem texto cru e estado da fila com a DLQ", async () => {
  const s3 = clienteFalso<S3Client>(() => { throw new Error("NoSuchBucket arn:aws:s3:::segredo"); });
  const sqs = clienteFalso<SQSClient>((c) => ({
    Attributes: String(c.input.QueueUrl).endsWith("-dlq")
      ? { ApproximateNumberOfMessages: "2" }
      : { ApproximateNumberOfMessages: "5", ApproximateNumberOfMessagesNotVisible: "1", ApproximateNumberOfMessagesDelayed: "0" },
  }));
  const sondas = new SondasDeSaude({
    timeoutMs: 500, bucket: "b", filaUrl: "http://sqs.local/000/fila", dlqUrl: "http://sqs.local/000/fila-dlq",
  }, { assertReady: async () => {} }, s3.cliente, sqs.cliente);

  const componentes = Object.fromEntries((await sondas.componentes()).map((c) => [c.chave, c]));
  assert.equal(componentes.banco.status, "ok");
  assert.equal(componentes.busca.status, "nao_configurado");
  assert.equal(componentes.armazenamento.status, "falha");
  assert.doesNotMatch(componentes.armazenamento.detalhe ?? "", /arn:/);
  assert.equal(componentes.fila.status, "ok");
  assert.deepEqual(await sondas.fila(), { pendentes: 5, em_processamento: 1, atrasadas: 0, falhas_dlq: 2 });
});

test("filtro do Cost Explorer: região e tag entram no E só quando configuradas", () => {
  const base = [
    { Dimensions: { Key: "SERVICE", Values: ["Amazon Bedrock"] } },
    { Dimensions: { Key: "RECORD_TYPE", Values: ["Usage"] } },
  ];
  assert.deepEqual(expressaoDoFiltro({ servicos: ["Amazon Bedrock"], regioes: [] }), { And: base });
  assert.deepEqual(expressaoDoFiltro({ servicos: ["Amazon Bedrock"], regioes: ["us-east-1"], tag: { chave: "projeto", valor: "traco" } }), {
    And: [...base, { Dimensions: { Key: "REGION", Values: ["us-east-1"] } },
      { Tags: { Key: "projeto", Values: ["traco"], MatchOptions: ["EQUALS"] } }],
  });
});
