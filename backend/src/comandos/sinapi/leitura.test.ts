import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { lerArgumentos, lerPlanilha } from "./importar";
import { LayoutInesperado } from "./erros";
import { lerAbasSinapi } from "./leitura";
import { abasFicticias, gravarPlanilhaFicticia } from "./planilha-ficticia";

let pasta = "";
let arquivo = "";

before(async () => {
  pasta = await mkdtemp(join(tmpdir(), "sinapi-"));
  arquivo = join(pasta, "SINAPI_Referência_ficticia.xlsx");
  await gravarPlanilhaFicticia(arquivo);
});

after(async () => {
  await rm(pasta, { recursive: true, force: true });
});

test("leitura: só as abas pedidas, com o nome sem depender de acento, e a fórmula preservada", async () => {
  const abas = await lerAbasSinapi(arquivo, ["CSD", "Analitico"]);
  assert.deepEqual([...abas.keys()].sort(), ["Analitico", "CSD"]);
  const linha = abas.get("CSD")?.find((l) => l.n === 11);
  assert.ok(linha?.celulas[1]?.valor === 0 || linha?.celulas[1]?.valor === null);
  assert.match(linha?.celulas[1]?.formula ?? "", /MATCH\(5001,/);
});

test("da planilha XLSX ao resultado: mesmo conteúdo da fixture fictícia", async () => {
  const p = await lerPlanilha(arquivo, { uf: "MT", mes: "2026-08", regime: "nao_desonerado" });
  assert.equal(p.insumos.length, 3);
  assert.equal(p.insumos.find((i) => i.codigo === "1002")?.preco, null);
  assert.deepEqual(p.composicoes.map((c) => c.codigo), ["5001", "5002"]);
  assert.equal(p.itens.filter((i) => i.tipo === "composicao").length, 1);
});

test("planilha com coluna trocada aborta já na leitura do arquivo", async () => {
  const abas = abasFicticias();
  const cab = abas.CSD?.[9];
  if (cab) [cab[2], cab[3]] = [cab[3] ?? null, cab[2] ?? null];
  const trocado = join(pasta, "trocado.xlsx");
  await gravarPlanilhaFicticia(trocado, abas);
  await assert.rejects(lerPlanilha(trocado, { uf: "MT", mes: "2026-08", regime: "nao_desonerado" }), LayoutInesperado);
});

test("argumentos: UF, mês e regime obrigatórios e validados", () => {
  assert.deepEqual(lerArgumentos(["a.xlsx", "--uf", "mt", "--mes", "2026-08", "--regime", "desonerado"]), {
    arquivo: "a.xlsx", uf: "MT", mes: "2026-08", regime: "desonerado", ensaio: false,
  });
  assert.throws(() => lerArgumentos(["a.xlsx", "--uf", "MT", "--mes", "2026-08"]), /obrigatórios/);
  assert.throws(() => lerArgumentos(["a.xlsx", "--uf", "XX", "--mes", "2026-08", "--regime", "desonerado"]), /--uf/);
  assert.throws(() => lerArgumentos(["a.xlsx", "--uf", "MT", "--mes", "08/2026", "--regime", "desonerado"]), /--mes/);
  assert.throws(() => lerArgumentos(["a.xlsx", "--uf", "MT", "--mes", "2026-08", "--regime", "onerado"]), /--regime/);
});
