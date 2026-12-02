import assert from "node:assert/strict";
import { test } from "node:test";
import { gravar, TAMANHO_LOTE, type Cliente } from "./gravacao";
import type { InsumoLido, PlanilhaSinapi } from "./layout";

class ClienteFalso implements Cliente {
  readonly consultas: { texto: string; valores: unknown[] }[] = [];
  constructor(private readonly apagadas: number) {}

  async query(texto: string, valores: unknown[] = []) {
    this.consultas.push({ texto, valores });
    if (texto.startsWith("DELETE")) return { rows: [], rowCount: this.apagadas };
    if (texto.includes("INSERT INTO sinapi_referencia")) return { rows: [{ id: "42" }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  }
}

const insumo = (n: number): InsumoLido => ({
  codigo: String(n), descricao: `INSUMO FICTÍCIO ${n}`, unidade: "UN", classificacao: null, origemPreco: null,
  preco: n % 2 ? null : "1.5", linha: n + 10,
});

const planilha = (insumos: InsumoLido[]): PlanilhaSinapi => ({
  pedido: { uf: "MT", mes: "2026-08", regime: "desonerado" },
  insumos,
  composicoes: [{ codigo: "5001", descricao: "C", unidade: null, grupo: null, situacao: null, custo: null, percentualAs: null, linha: 11 }],
  itens: [
    { composicao: "5001", ordem: 1, tipo: "insumo", codigo: "1", descricao: null, unidade: null, coeficiente: "2", linha: 12 },
    { composicao: "5001", ordem: 2, tipo: "composicao", codigo: "5000", descricao: null, unidade: null, coeficiente: null, linha: 13 },
  ],
});

test("reimportação: apaga a referência do mesmo trio antes de inserir a nova", async () => {
  const db = new ClienteFalso(1);
  const resumo = await gravar(db, planilha([insumo(1)]), { arquivo: "x.xlsx", sha256: "a".repeat(64) });
  assert.equal(resumo.substituiu, true);
  assert.match(db.consultas[0]?.texto ?? "", /^DELETE FROM sinapi_referencia WHERE uf = \$1/);
  assert.deepEqual(db.consultas[0]?.valores, ["MT", "2026-08", "desonerado"]);
  assert.match(db.consultas[1]?.texto ?? "", /INSERT INTO sinapi_referencia/);
  assert.ok(db.consultas.slice(2).every((c) => c.valores[0] === "42"));
});

test("primeira importação não substitui nada", async () => {
  const resumo = await gravar(new ClienteFalso(0), planilha([insumo(1)]), { arquivo: "x.xlsx", sha256: "b".repeat(64) });
  assert.equal(resumo.substituiu, false);
});

test("valores vão por parâmetro, em lotes; ausência segue null e o item aponta para insumo OU composição filha", async () => {
  const db = new ClienteFalso(0);
  const insumos = Array.from({ length: TAMANHO_LOTE + 1 }, (_, i) => insumo(i + 1));
  const resumo = await gravar(db, planilha(insumos), { arquivo: "x.xlsx", sha256: "c".repeat(64) });
  assert.equal(resumo.insumos, TAMANHO_LOTE + 1);
  const lotes = db.consultas.filter((c) => c.texto.includes("INSERT INTO sinapi_insumo"));
  assert.deepEqual(lotes.map((c) => (c.valores[1] as string[]).length), [TAMANHO_LOTE, 1]);
  assert.equal((lotes[0]?.valores[6] as (string | null)[])[0], null);
  const itens = db.consultas.find((c) => c.texto.includes("INSERT INTO sinapi_composicao_item"));
  assert.deepEqual(itens?.valores[3], ["1", null]);
  assert.deepEqual(itens?.valores[4], [null, "5000"]);
  assert.deepEqual(itens?.valores[7], ["2", null]);
});
