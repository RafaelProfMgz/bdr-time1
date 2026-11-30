import assert from "node:assert/strict";
import { test } from "node:test";
import { ErroDoBanco } from "../erro-banco";
import { Extraido } from "./extracao";
import { gravar, Obras, novoResumo, type Cliente } from "./gravacao";

const EMPRESA = "22222222-2222-4222-8222-222222222222";
const SECRETO = "valor-da-celula-fictício";

test("falha do pg no lote sai com código, tabela e origem do lote, sem o valor da célula", async () => {
  const db: Cliente = {
    async query() {
      throw Object.assign(new Error(`invalid input syntax for type numeric: "${SECRETO}"`), { code: "22P02", severity: "ERROR" });
    },
  };
  const ext = new Extraido();
  ext.registros.set("planilha_linha", [
    { aba: "Custos", linha: 4, campos: { valores: "[]" } },
    { aba: "Custos", linha: 7, campos: { valores: "[]" } },
  ]);
  const resumo = novoResumo();
  await assert.rejects(
    gravar(db, EMPRESA, { id: 1, obraId: 1 }, ext, new Obras(db, EMPRESA, resumo), resumo),
    (erro: unknown) => {
      assert.ok(erro instanceof ErroDoBanco);
      assert.equal(erro.message, "erro do banco (código 22P02, tabela planilha_linha, origem lote da aba Custos, linhas 4-7)");
      assert.ok(!erro.message.includes(SECRETO));
      return true;
    },
  );
});
