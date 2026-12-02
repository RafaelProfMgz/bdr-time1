import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, test } from "node:test";
import { ErroDeSintaxe, lerArgumentosExtrair, lerArgumentosImportar } from "./argumentos";
import { ErroDeUso } from "./erros";

const pasta = mkdtempSync(join(tmpdir(), "args-obra-"));
after(() => rmSync(pasta, { recursive: true, force: true }));

test("importar-obra: mesmos argumentos do legado", () => {
  assert.deepEqual(lerArgumentosImportar([pasta, "--criar-empresa", "BDR"]), {
    pasta, empresaId: undefined, criarEmpresa: "BDR", dryRun: false, nomeObra: basename(pasta),
  });
  const r = lerArgumentosImportar([pasta, "--empresa-id", "x", "--nome-obra", "Obra"]);
  assert.deepEqual(r === "ajuda" ? null : [r.empresaId, r.nomeObra], ["x", "Obra"]);
  assert.equal((lerArgumentosImportar([pasta, "--dry-run"]) as { dryRun: boolean }).dryRun, true);
  assert.throws(() => lerArgumentosImportar([pasta]), ErroDeUso);
  assert.throws(() => lerArgumentosImportar([pasta, "--empresa-id", "x", "--criar-empresa", "y"]), ErroDeSintaxe);
  assert.throws(() => lerArgumentosImportar([]), ErroDeSintaxe);
  assert.throws(() => lerArgumentosImportar([join(pasta, "nao-existe"), "--dry-run"]), /Pasta não encontrada/);
  assert.throws(() => lerArgumentosImportar([pasta, "--dry-run", "--desconhecido"]), ErroDeSintaxe);
  assert.equal(lerArgumentosImportar(["--help"]), "ajuda");
});

test("extrair-textos: empresa padrão BDR e --refazer", () => {
  assert.deepEqual(lerArgumentosExtrair([pasta]), { pasta, empresa: "BDR", nomeObra: basename(pasta), refazer: false });
  assert.deepEqual(lerArgumentosExtrair([pasta, "--empresa", "Outra", "--refazer", "--nome-obra", "N"]), {
    pasta, empresa: "Outra", nomeObra: "N", refazer: true,
  });
});
