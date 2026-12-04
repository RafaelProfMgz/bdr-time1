import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { metricasMonitoradas, type CustoDiario } from "../domain/admin";
import { AdminService, motivoDoErro, type ConfigDaCentral } from "./admin.service";
import type { FonteDeCustos, FonteDeMetricas, PontoDeMetrica, SondaDeSaude } from "./portas";

const ator = (uid: string) => ({ uid, usuario: { id: "u", email: "a@example.test", nome: null }, origem: {} }) as Ator;
const ADMIN = ator("uid-admin");

class CustosFalsos implements FonteDeCustos {
  chamadas: string[][] = [];
  constructor(public linhas: CustoDiario[] | Error, public restante: string | null | Error = "10") {}
  async diario(inicio: string, fim: string) {
    this.chamadas.push(["diario", inicio, fim]);
    if (this.linhas instanceof Error) throw this.linhas;
    return this.linhas;
  }
  async previsao(inicio: string, fim: string) {
    this.chamadas.push(["previsao", inicio, fim]);
    if (this.restante instanceof Error) throw this.restante;
    return this.restante;
  }
}

class MetricasFalsas implements FonteDeMetricas {
  chamadas = 0;
  constructor(public series: Map<string, PontoDeMetrica[]> | Error) {}
  async consultar() {
    this.chamadas += 1;
    if (this.series instanceof Error) throw this.series;
    return this.series;
  }
}

const saudeFalsa: SondaDeSaude = {
  componentes: async () => [{ chave: "banco", nome: "Banco de dados", status: "ok", latencia_ms: 3, detalhe: null }],
  fila: async () => { throw new Error("sem fila"); },
};

const erroAws = (name: string) => Object.assign(new Error("arn:aws:iam::000000000000:role/x não pode"), { name });

function montar(opcoes: { custos?: CustosFalsos; metricas?: MetricasFalsas; config?: Partial<ConfigDaCentral> } = {}) {
  let agora = new Date("2026-12-04T12:00:00Z");
  const custos = opcoes.custos ?? new CustosFalsos([
    { data: "2026-12-01", servico: "Amazon Bedrock", valor: "2.5", moeda: "USD", estimado: false },
    { data: "2026-12-03", servico: "Amazon Simple Storage Service", valor: "0.5", moeda: "USD", estimado: true },
  ]);
  const metricas = opcoes.metricas ?? new MetricasFalsas(new Map());
  const servico = new AdminService({ custos, metricas, saude: saudeFalsa }, {
    uids: ["uid-admin"], filtro: { servicos: ["Amazon Bedrock"], regioes: ["us-east-1"] }, orcamentoMensalUsd: "20", custoCacheMs: 3_600_000,
    metricas: metricasMonitoradas({ bucket: "b", modeloBedrock: "m", fila: "f" }), ...opcoes.config,
  }, () => agora);
  return { servico, custos, metricas, avancar: (ms: number) => { agora = new Date(agora.getTime() + ms); } };
}

test("só UIDs da lista abrem a central; lista vazia fecha para todos", async () => {
  const { servico } = montar();
  await assert.rejects(() => servico.custos(ator("outro")), (e) => e instanceof ErroAcesso && e.status === 403);
  await assert.rejects(() => servico.uso(ator("outro")), ErroAcesso);
  await assert.rejects(() => servico.saude(ator("outro")), ErroAcesso);
  const fechada = montar({ config: { uids: [] } }).servico;
  await assert.rejects(() => fechada.custos(ADMIN), ErroAcesso);
});

test("custos: total do mês, previsão de fechamento e percentual do orçamento", async () => {
  const { servico, custos } = montar();
  const resposta = await servico.custos(ADMIN);
  assert.equal(resposta.disponivel, true);
  assert.deepEqual(resposta.mes, {
    inicio: "2026-12-01", ate: "2026-12-04", total: "3.00", previsao_fim_do_mes: "13.00", orcamento: "20",
    percentual_orcamento: "15.0", percentual_previsao: "65.0",
  });
  assert.deepEqual(resposta.por_servico.map((s) => s.servico), ["Amazon Bedrock", "Amazon Simple Storage Service"]);
  assert.deepEqual(custos.chamadas, [["diario", "2026-11-05", "2026-12-05"], ["previsao", "2026-12-05", "2027-01-01"]]);
  assert.match(resposta.aviso, /compartilhada/);
  assert.match(resposta.aviso, /us-east-1/);
});

test("custos ficam em cache: o Cost Explorer cobra por chamada", async () => {
  const { servico, custos, avancar } = montar();
  await Promise.all([servico.custos(ADMIN), servico.custos(ADMIN)]);
  await servico.custos(ADMIN);
  assert.equal(custos.chamadas.length, 2);
  avancar(3_600_001);
  await servico.custos(ADMIN);
  assert.equal(custos.chamadas.length, 4);
});

test("sem previsão da AWS a previsão é null, nunca estimada pela central", async () => {
  const { servico } = montar({ custos: new CustosFalsos([], erroAws("DataUnavailableException")) });
  const resposta = await servico.custos(ADMIN);
  assert.equal(resposta.mes.total, "0.00");
  assert.equal(resposta.mes.previsao_fim_do_mes, null);
  assert.equal(resposta.mes.percentual_previsao, null);
});

test("Cost Explorer sem permissão: indisponível, valores null e motivo sem ARN", async () => {
  const { servico } = montar({ custos: new CustosFalsos(erroAws("AccessDeniedException")) });
  const resposta = await servico.custos(ADMIN);
  assert.equal(resposta.disponivel, false);
  assert.equal(resposta.mes.total, null);
  assert.equal(resposta.mes.orcamento, "20");
  assert.deepEqual(resposta.diario, []);
  assert.match(resposta.motivo ?? "", /Sem permissão/);
  assert.doesNotMatch(resposta.motivo ?? "", /arn:/);
});

test("uso: soma para métricas de soma, último ponto para as demais e null sem dado", async () => {
  const { servico } = montar({ metricas: new MetricasFalsas(new Map([
    ["fila_enviadas", [{ instante: "2026-12-04T10:00:00.000Z", valor: 3 }, { instante: "2026-12-04T11:00:00.000Z", valor: 4 }]],
    ["fila_idade", [{ instante: "2026-12-04T10:00:00.000Z", valor: 90 }, { instante: "2026-12-04T11:55:00.000Z", valor: 12.5 }]],
  ])) });
  const resposta = await servico.uso(ADMIN);
  const por = Object.fromEntries(resposta.metricas.map((m) => [m.chave, m]));
  assert.equal(por.fila_enviadas.resumo, "7");
  assert.equal(por.fila_enviadas.resumo_tipo, "soma");
  assert.equal(por.fila_idade.resumo, "12.5");
  assert.equal(por.fila_idade.resumo_tipo, "ultimo");
  assert.equal(por.s3_tamanho.resumo, null);
  assert.deepEqual(por.s3_tamanho.serie, []);
});

test("uso: CloudWatch fora do ar devolve as métricas com resumo null", async () => {
  const { servico } = montar({ metricas: new MetricasFalsas(erroAws("CredentialsProviderError")) });
  const resposta = await servico.uso(ADMIN);
  assert.equal(resposta.disponivel, false);
  assert.match(resposta.motivo ?? "", /Credenciais/);
  assert.ok(resposta.metricas.every((m) => m.resumo === null));
});

test("saúde: fila sem resposta vira null, componentes passam como vieram", async () => {
  const resposta = await montar().servico.saude(ADMIN);
  assert.equal(resposta.fila, null);
  assert.equal(resposta.componentes[0].status, "ok");
});

test("o motivo do erro nunca repete a mensagem da AWS", () => {
  assert.equal(motivoDoErro(erroAws("Qualquer"), "ler o CloudWatch"), "Não foi possível ler o CloudWatch agora.");
  assert.match(motivoDoErro(erroAws("TimeoutError"), "ler o CloudWatch"), /a tempo/);
});

test("com a tag de custo, o aviso diz que a soma é só dos recursos marcados", async () => {
  const { servico } = montar({ config: { filtro: { servicos: ["Amazon Bedrock"], regioes: ["us-east-1"], tag: { chave: "projeto", valor: "traco" } } } });
  const resposta = await servico.custos(ADMIN);
  assert.match(resposta.aviso, /tag projeto=traco/);
  assert.doesNotMatch(resposta.aviso, /compartilhada/);
});
