import assert from "node:assert/strict";
import { test } from "node:test";
import type { Execucao } from "../config";
import { DadosFalsos, indicesFalsos, ServidorMeiliFalso } from "./dobles";
import { Executor, SAIDA_FALHA, SAIDA_OK, type Esperar, type Trava } from "./executor";
import { Indexador } from "./indexador";
import { BancoErro } from "./portas";

class TravaFalsa implements Trava {
  obtidas = 0;
  liberadas = 0;
  tentativas = 0;
  livre = true;
  caiu = false;
  async tentar() {
    this.tentativas += 1;
    if (!this.livre) return false;
    this.obtidas += 1;
    return true;
  }
  async liberar() {
    this.liberadas += 1;
  }
  perdida() {
    return this.caiu;
  }
}

const saida = () => {
  const linhas: string[] = [];
  return { linhas, log: (m: string) => linhas.push(m), warn: (m: string) => linhas.push(`aviso: ${m}`) };
};

function montar(execucao: Execucao, opcoes: { modo?: "ativo" | "homologacao"; reindexar?: boolean; esperar?: Esperar } = {}) {
  const dados = new DadosFalsos();
  const servidor = new ServidorMeiliFalso();
  const indexador = new Indexador(dados, indicesFalsos(servidor, "p"), { modo: opcoes.modo ?? "ativo", dormir: async () => undefined });
  const trava = new TravaFalsa();
  const s = saida();
  const executor = new Executor(
    indexador, trava, { modo: opcoes.modo ?? "ativo", reindexar: opcoes.reindexar ?? false, execucao, prefixo: "p" }, s, opcoes.esperar,
  );
  return { dados, servidor, indexador, trava, executor, saida: s };
}

test("--uma-vez drena, libera a trava e sai com 0", async () => {
  const { executor, trava, indexador } = montar({ tipo: "uma-vez" });
  let drenados = 0;
  indexador.drenar = async () => ++drenados;
  assert.equal(await executor.executar(), SAIDA_OK);
  assert.deepEqual([drenados, trava.obtidas, trava.liberadas], [1, 1, 1]);
});

test("--uma-vez com outra instância rodando não indexa e sai com 0", async () => {
  const { executor, trava, indexador } = montar({ tipo: "uma-vez" });
  trava.livre = false;
  indexador.drenar = async () => { throw new Error("não deveria rodar"); };
  assert.equal(await executor.executar(), SAIDA_OK);
  assert.equal(trava.liberadas, 0);
});

test("--uma-vez com falha do banco sai com 1 e libera a trava; outro erro é relançado", async () => {
  const falha = montar({ tipo: "uma-vez" });
  falha.indexador.drenar = async () => { throw new BancoErro("fora do ar"); };
  assert.equal(await falha.executor.executar(), SAIDA_FALHA);
  assert.equal(falha.trava.liberadas, 1);

  const bug = montar({ tipo: "uma-vez" });
  bug.indexador.drenar = async () => { throw new TypeError("bug"); };
  await assert.rejects(bug.executor.executar(), TypeError);
  assert.equal(bug.trava.liberadas, 1);
});

test("--intervalo repete com espera, adia ciclo com falha transitória e para no sinal", async () => {
  let ciclos = 0;
  const esperas: number[] = [];
  const ctx = montar({ tipo: "intervalo", segundos: 7 }, {
    esperar: async (ms) => {
      esperas.push(ms);
      if (esperas.length === 3) ctx.executor.parar();
    },
  });
  ctx.indexador.drenar = async () => {
    ciclos += 1;
    if (ciclos === 2) throw new BancoErro("fora do ar");
    return 0;
  };
  assert.equal(await ctx.executor.executar(), SAIDA_OK);
  assert.deepEqual([ciclos, esperas, ctx.trava.obtidas, ctx.trava.liberadas], [3, [7000, 7000, 7000], 3, 3]);
  assert.ok(ctx.saida.linhas.some((l) => l.includes("Indexação adiada")));
});

test("--intervalo sem a trava espera o próximo intervalo sem indexar", async () => {
  const ctx = montar({ tipo: "intervalo", segundos: 1 }, { esperar: async () => ctx.executor.parar() });
  ctx.trava.livre = false;
  ctx.indexador.drenar = async () => { throw new Error("não deveria rodar"); };
  assert.equal(await ctx.executor.executar(), SAIDA_OK);
  assert.equal(ctx.trava.tentativas, 1);
});

test("o sinal de parada interrompe o ciclo entre lotes e a espera é abortada", async () => {
  const ctx = montar({ tipo: "intervalo", segundos: 3600 });
  ctx.dados.itens.set(1, { consultavel: true, linha: { id: "1", empresa_id: "e", obra_id: 1, descricao: "x", quantidade: "1" } });
  const original = ctx.indexador.passo.bind(ctx.indexador);
  let passos = 0;
  ctx.indexador.passo = async () => {
    passos += 1;
    ctx.executor.parar();
    return original();
  };
  assert.equal(await ctx.executor.executar(), SAIDA_OK);
  assert.equal(passos, 1);
  assert.equal(ctx.trava.liberadas, 1);
});

test("trava perdida durante o ciclo interrompe e falha", async () => {
  const ctx = montar({ tipo: "uma-vez" });
  ctx.indexador.drenar = async (continuar) => {
    ctx.trava.caiu = true;
    assert.equal(continuar(), false);
    return 0;
  };
  await assert.rejects(ctx.executor.executar(), /trava/);
  assert.equal(ctx.trava.liberadas, 1);
});

test("homologação e reindexar chamam a operação própria", async () => {
  const hml = montar({ tipo: "uma-vez" }, { modo: "homologacao" });
  assert.equal(await hml.executor.executar(), SAIDA_OK);
  assert.ok(hml.saida.linhas.some((l) => l.includes("homologação reconstruído")));

  const re = montar({ tipo: "uma-vez" }, { reindexar: true });
  assert.equal(await re.executor.executar(), SAIDA_OK);
  assert.ok(re.saida.linhas.some((l) => l.includes("Índices em dia")));
});
