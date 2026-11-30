import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAVE_TRAVA_INSTANCIA, TravaPostgres, type ClienteTrava } from "./trava-postgres";

class ClienteFalso implements ClienteTrava {
  consultas: { sql: string; valores?: unknown[] }[] = [];
  encerrado = false;
  ouvinte?: () => void;
  constructor(private readonly obtida: boolean, private readonly falhaConexao = false) {}
  async connect() {
    if (this.falhaConexao) throw new Error("sem conexão");
  }
  async query(sql: string, valores?: unknown[]) {
    this.consultas.push({ sql, valores });
    return { rows: [{ obtida: this.obtida }] };
  }
  async end() {
    this.encerrado = true;
  }
  on(_evento: "error", ouvinte: () => void) {
    this.ouvinte = ouvinte;
    return this;
  }
}

test("obtém a trava com pg_try_advisory_lock e a libera fechando a conexão", async () => {
  const cliente = new ClienteFalso(true);
  const trava = new TravaPostgres({}, () => cliente);
  assert.equal(await trava.tentar(), true);
  assert.deepEqual(cliente.consultas[0].valores, [CHAVE_TRAVA_INSTANCIA]);
  assert.match(cliente.consultas[0].sql, /pg_try_advisory_lock/);
  await trava.liberar();
  assert.match(cliente.consultas[1].sql, /pg_advisory_unlock/);
  assert.equal(cliente.encerrado, true);
});

test("sem a trava fecha a conexão e devolve false", async () => {
  const cliente = new ClienteFalso(false);
  assert.equal(await new TravaPostgres({}, () => cliente).tentar(), false);
  assert.equal(cliente.encerrado, true);
});

test("falha de conexão fecha o cliente e propaga", async () => {
  const cliente = new ClienteFalso(true, true);
  await assert.rejects(new TravaPostgres({}, () => cliente).tentar(), /sem conexão/);
  assert.equal(cliente.encerrado, true);
});

test("erro na conexão da trava marca a trava como perdida", async () => {
  const cliente = new ClienteFalso(true);
  const trava = new TravaPostgres({}, () => cliente);
  await trava.tentar();
  assert.equal(trava.perdida(), false);
  cliente.ouvinte?.();
  assert.equal(trava.perdida(), true);
});
