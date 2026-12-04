import assert from "node:assert/strict";
import { test } from "node:test";
import { filasDaUrl, metricasMonitoradas, percentual, periodoDoMes, resumirCustos, valorDeMetrica } from "./admin";

test("o período do mês é em UTC e a consulta cobre 30 dias ou desde o dia 1", () => {
  assert.deepEqual(periodoDoMes(new Date("2026-12-04T23:30:00Z")), {
    hoje: "2026-12-04", inicio: "2026-12-01", fim: "2027-01-01", amanha: "2026-12-05", consultaDesde: "2026-11-05",
  });
  assert.equal(periodoDoMes(new Date("2026-12-31T10:00:00Z")).consultaDesde, "2026-12-01");
  assert.equal(periodoDoMes(new Date("2026-12-31T10:00:00Z")).amanha, "2027-01-01");
});

test("o resumo soma só o mês corrente por serviço e todos os dias no diário, sem erro de ponto flutuante", () => {
  const linha = (data: string, servico: string, valor: string, estimado = false) =>
    ({ data, servico, valor, moeda: "USD", estimado });
  const resumo = resumirCustos([
    linha("2026-11-30", "Amazon Simple Storage Service", "5"),
    linha("2026-12-01", "Amazon Simple Storage Service", "0.1"),
    linha("2026-12-01", "Amazon Bedrock", "0.2"),
    linha("2026-12-02", "Amazon Bedrock", "1.004", true),
    linha("2026-12-02", "Amazon Transcribe", "0"),
    linha("2026-12-02", "Amazon Simple Queue Service", "0.0000004"),
  ], new Date("2026-12-02T12:00:00Z"));

  assert.equal(resumo.total_do_mes, "1.30");
  assert.deepEqual(resumo.por_servico, [
    { servico: "Amazon Bedrock", total: "1.20" },
    { servico: "Amazon Simple Storage Service", total: "0.10" },
  ]);
  assert.deepEqual(resumo.diario.slice(-3), [
    { data: "2026-11-30", total: "5.00", estimado: false },
    { data: "2026-12-01", total: "0.30", estimado: false },
    { data: "2026-12-02", total: "1.00", estimado: true },
  ]);
});

test("o diário tem os 30 dias consultados; dia que a AWS omitiu entra com 0.00", () => {
  const resumo = resumirCustos([{ data: "2026-11-20", servico: "Amazon Bedrock", valor: "2", moeda: "USD", estimado: false }],
    new Date("2026-12-04T12:00:00Z"));
  assert.equal(resumo.diario.length, 30);
  assert.equal(resumo.diario[0].data, "2026-11-05");
  assert.equal(resumo.diario.at(-1)?.data, "2026-12-04");
  assert.deepEqual(resumo.diario.find((d) => d.data === "2026-11-21"), { data: "2026-11-21", total: "0.00", estimado: false });
  assert.equal(resumo.diario.find((d) => d.data === "2026-11-20")?.total, "2.00");
});

test("sem linhas o total é 0.00 de fato (a AWS respondeu), não ausência", () => {
  const resumo = resumirCustos([], new Date("2026-12-02T12:00:00Z"));
  assert.equal(resumo.total_do_mes, "0.00");
  assert.deepEqual(resumo.por_servico, []);
});

test("percentual é null sem orçamento ou sem valor", () => {
  assert.equal(percentual("25", "100"), "25.0");
  assert.equal(percentual("1", "3"), "33.3");
  assert.equal(percentual(null, "100"), null);
  assert.equal(percentual("10", null), null);
  assert.equal(percentual("10", "0"), null);
});

test("a DLQ segue o padrão <fila>-dlq da URL do SQS", () => {
  assert.deepEqual(filasDaUrl("https://sqs.us-east-1.amazonaws.com/000000000000/traco-hml-extracao"), {
    fila: "traco-hml-extracao", dlq: "traco-hml-extracao-dlq",
    dlqUrl: "https://sqs.us-east-1.amazonaws.com/000000000000/traco-hml-extracao-dlq",
  });
  assert.equal(filasDaUrl(undefined), null);
});

test("métricas do servidor só entram com a instância configurada", () => {
  const base = { bucket: "b", modeloBedrock: "m" };
  const sem = metricasMonitoradas(base).map((m) => m.chave);
  assert.ok(!sem.includes("ec2_cpu"));
  assert.ok(!sem.includes("fila_enviadas"));
  const com = metricasMonitoradas({ ...base, instanciaEc2: "i-0123456789abcdef0", fila: "f", dlq: "f-dlq" }).map((m) => m.chave);
  assert.ok(com.includes("ec2_cpu") && com.includes("fila_enviadas") && com.includes("dlq_visiveis"));
  assert.equal(new Set(com).size, com.length);
});

test("valor de métrica tem até duas casas, sem zeros à direita", () => {
  assert.equal(valorDeMetrica(12.345), "12.35");
  assert.equal(valorDeMetrica(10), "10");
  assert.equal(valorDeMetrica(0), "0");
  assert.equal(valorDeMetrica(1.5), "1.5");
  assert.equal(valorDeMetrica(3 * 1024 ** 3, 1024 ** 3), "3");
});
