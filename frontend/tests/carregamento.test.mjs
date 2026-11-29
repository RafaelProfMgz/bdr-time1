import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ATRASO_SKELETON_MS, deveExibirSkeleton } from "../lib/carregamento.ts";
import { respostaPertenceAConsultaAtual } from "../lib/estado-consulta.ts";

function criarGerador(seed) {
  let estado = seed >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 0x1_0000_0000;
  };
}

function inteiro(gerar, minimo, maximo) {
  return minimo + Math.floor(gerar() * (maximo - minimo + 1));
}

test("deveExibirSkeleton muda exatamente entre 399 e 400 ms", () => {
  assert.equal(deveExibirSkeleton(399), false);
  assert.equal(deveExibirSkeleton(400), true);
  assert.equal(deveExibirSkeleton(999, 1_000), false);
  assert.equal(deveExibirSkeleton(1_000, 1_000), true);
});

test("Carregando mantém a subárvore no layout enquanto ela está invisível", () => {
  const fonte = readFileSync(new URL("../components/Carregando.tsx", import.meta.url), "utf8");
  assert.match(fonte, /exibirSkeleton \? "" : "invisible"/);
  assert.match(fonte, /aria-hidden="true"[\s\S]*\{children\}/);
  assert.doesNotMatch(fonte, /exibirSkeleton\s*&&\s*children/);
});

// Feature: frontend-melhorias-ui-ux, Property 5: O skeleton respeita exatamente o limiar.
// **Validates: Requirements 2.5, 2.6, 2.17**
test("Property 5: tempos gerados respeitam o limiar de 400 ms", () => {
  const gerar = criarGerador(0x5c4e1e70);

  for (let caso = 0; caso < 500; caso += 1) {
    const antesDoLimiar = inteiro(gerar, 0, ATRASO_SKELETON_MS - 1);
    const noOuDepoisDoLimiar = inteiro(gerar, ATRASO_SKELETON_MS, 60_000);
    assert.equal(deveExibirSkeleton(antesDoLimiar), false, `tempo antes do limiar: ${antesDoLimiar}`);
    assert.equal(deveExibirSkeleton(noOuDepoisDoLimiar), true, `tempo no/depois do limiar: ${noOuDepoisDoLimiar}`);
  }
});

test("respostaPertenceAConsultaAtual compara a chave e a versão", () => {
  const atual = { chave: "empresa-1:/orcamentos", versao: 3 };
  assert.equal(respostaPertenceAConsultaAtual(atual, atual), true);
  assert.equal(respostaPertenceAConsultaAtual({ ...atual, versao: 2 }, atual), false);
  assert.equal(respostaPertenceAConsultaAtual({ ...atual, chave: "empresa-2:/orcamentos" }, atual), false);
});

// Feature: frontend-melhorias-ui-ux, Property 6: Retentativa preserva a identidade da consulta.
// **Validates: Requirements 2.1, 2.2, 2.3, 2.10**
test("Property 6: somente a resposta da retentativa mais recente é aceita", () => {
  const gerar = criarGerador(0x6e7e17a1);

  for (let caso = 0; caso < 300; caso += 1) {
    const empresa = `empresa-${inteiro(gerar, 1, 10_000)}`;
    const caminho = `/recurso/${inteiro(gerar, 1, 10_000)}`;
    const chave = `${empresa}:${caminho}`;
    const retentativas = inteiro(gerar, 0, 40);
    const atual = { chave, versao: retentativas };

    for (let versao = 0; versao < retentativas; versao += 1) {
      assert.equal(
        respostaPertenceAConsultaAtual({ chave, versao }, atual),
        false,
        `a versão obsoleta ${versao} foi aceita diante da versão ${retentativas}`,
      );
    }

    assert.equal(respostaPertenceAConsultaAtual({ chave, versao: retentativas }, atual), true);
    assert.equal(
      respostaPertenceAConsultaAtual({ chave: `${empresa}-outra:${caminho}`, versao: retentativas }, atual),
      false,
    );
  }
});
