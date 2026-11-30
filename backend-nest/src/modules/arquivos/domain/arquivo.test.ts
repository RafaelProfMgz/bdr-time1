import assert from "node:assert/strict";
import { test } from "node:test";
import { chaveDoArquivo, extensaoDoArquivo, idDaEntidade, nomeDoArquivo, semCopiaNoS3 } from "./arquivo";

const SHA = "a".repeat(64);
const EMPRESA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("o nome vem do último componente do caminho, como PurePath.name", () => {
  assert.equal(nomeDoArquivo("planta.pdf"), "planta.pdf");
  assert.equal(nomeDoArquivo("pasta/sub/planta.pdf"), "planta.pdf");
  assert.equal(nomeDoArquivo("pasta//./planta.pdf/"), "planta.pdf");
  assert.equal(nomeDoArquivo("a\\b.pdf"), "a\\b.pdf");
  assert.equal(nomeDoArquivo(".."), "..");
  assert.equal(nomeDoArquivo("/"), "arquivo");
  assert.equal(nomeDoArquivo("."), "arquivo");
});

test("a extensão é o sufixo em minúsculas, até 10 caracteres, ou nula", () => {
  assert.equal(extensaoDoArquivo("Planta.PDF"), "pdf");
  assert.equal(extensaoDoArquivo("arquivo.tar.gz"), "gz");
  assert.equal(extensaoDoArquivo(".gitignore"), null);
  assert.equal(extensaoDoArquivo("sem-extensao"), null);
  assert.equal(extensaoDoArquivo("termina."), null);
  assert.equal(extensaoDoArquivo(".."), null);
  assert.equal(extensaoDoArquivo("a.abcdefghijklmnop"), "abcdefghij");
});

test("a chave é por conteúdo: empresa, sha256 e extensão", () => {
  assert.equal(chaveDoArquivo(EMPRESA, SHA, "pdf"), `empresas/${EMPRESA}/arquivos/${SHA}.pdf`);
  assert.equal(chaveDoArquivo(EMPRESA, SHA, null), `empresas/${EMPRESA}/arquivos/${SHA}`);
});

test("só chave local/ fica sem cópia no S3", () => {
  assert.equal(semCopiaNoS3("local/obra/a.pdf"), true);
  assert.equal(semCopiaNoS3("empresas/x/local/a.pdf"), false);
});

test("id inteiro aceita o que int() aceita e fica entre 1 e 2**63-1", () => {
  assert.equal(idDaEntidade("obra", "12"), "12");
  assert.equal(idDaEntidade("obra", " +1_2 "), "12");
  assert.equal(idDaEntidade("controle_proposta", "9223372036854775807"), "9223372036854775807");
  for (const bruto of ["0", "-3", "9223372036854775808", "1.5", "abc", "", "1__2", "_1"]) {
    assert.equal(idDaEntidade("armazem_graneleiro", bruto), undefined, bruto);
  }
});

test("id uuid aceita as formas de UUID() e devolve o formato canônico", () => {
  const canonico = "11111111-2222-4333-8444-555555555555";
  assert.equal(idDaEntidade("fornecedor", canonico.toUpperCase()), canonico);
  assert.equal(idDaEntidade("orcamento", canonico.replaceAll("-", "")), canonico);
  assert.equal(idDaEntidade("orcamento", `{${canonico}}`), canonico);
  assert.equal(idDaEntidade("orcamento", `urn:uuid:${canonico}`), canonico);
  for (const bruto of ["12", "", `${canonico}0`, "zzzzzzzz-2222-4333-8444-555555555555"]) {
    assert.equal(idDaEntidade("fornecedor", bruto), undefined, bruto);
  }
});
