import assert from "node:assert/strict";
import { test } from "node:test";
import { RankingNaoFinito, type AtributosRanking, type CandidatoRanking } from "../domain/planejamento";
import { LIMITE_MEDIDA, LIMITE_TEXTO, prepararEntrada } from "./entrada-similaridade";

const PEDIDO: AtributosRanking = { tipologia: "Galpão industrial", area: 4800, capacidade: null, comprimento: null, largura: null, altura: null, fundacao: "Hélice contínua", uf: "SP" };
const obra = (id: string, extra: Partial<CandidatoRanking> = {}): CandidatoRanking => ({ ...PEDIDO, id, ...extra });

test("entrada dentro dos limites segue igual", () => {
  const candidatos = [obra("1"), obra("2", { area: 1e15, fundacao: "x".repeat(LIMITE_TEXTO) })];
  assert.deepEqual(prepararEntrada(PEDIDO, candidatos), { chaves: PEDIDO, candidatos });
});

test("medida acima de 1e15 divide o campo inteiro por uma potência de 2, sem perder precisão", () => {
  const { chaves, candidatos } = prepararEntrada(PEDIDO, [obra("1", { area: 3e20 }), obra("2", { area: 1.5e16, largura: 7 }), obra("3", { area: null })]);
  const fator = chaves.area as number / 4800;
  assert.ok(Number.isInteger(Math.log2(fator)));
  assert.equal(candidatos[0].area, 3e20 * fator);
  assert.equal(candidatos[1].area, 1.5e16 * fator);
  assert.equal(candidatos[2].area, null);
  assert.ok(candidatos.every((c) => c.area === null || Math.abs(c.area) <= LIMITE_MEDIDA));
  assert.equal(candidatos[1].largura, 7);
  assert.equal((candidatos[0].area as number) / (chaves.area as number), 3e20 / 4800);
});

test("medida negativa acima do limite também entra no contrato", () => {
  const { candidatos } = prepararEntrada(PEDIDO, [obra("1", { altura: -2e15 })]);
  assert.ok(Math.abs(candidatos[0].altura as number) <= LIMITE_MEDIDA);
});

test("medida não finita é RankingNaoFinito", () => {
  assert.throws(() => prepararEntrada(PEDIDO, [obra("1", { area: Infinity })]), RankingNaoFinito);
});

test("texto acima de 255 caracteres vira o mesmo conjunto de palavras em código curto, em todos os textos do campo", () => {
  const longa = `Estaca hélice contínua de concreto ${"armado ".repeat(60)}com o fuste moldado no local`;
  assert.ok(longa.length > LIMITE_TEXTO);
  const { chaves, candidatos } = prepararEntrada({ ...PEDIDO, fundacao: "Hélice Contínua" }, [
    obra("1", { fundacao: longa }), obra("2", { fundacao: "Radier" }), obra("3", { fundacao: null }), obra("4", { fundacao: "estaca" }),
  ]);
  const [pedido, longo, radier, nulo, generico] = [chaves.fundacao, ...candidatos.map((c) => c.fundacao)];
  const palavras = (t: string | null) => new Set(t?.split(" "));
  assert.ok(candidatos.every((c) => (c.fundacao?.length ?? 0) <= LIMITE_TEXTO));
  assert.ok([...palavras(pedido)].every((p) => palavras(longo).has(p)), "pedido continua contido na obra longa");
  assert.ok(![...palavras(radier)].some((p) => palavras(pedido).has(p)));
  assert.equal(nulo, null);
  assert.equal(generico, "estaca", "texto só com palavras genéricas fica como está");
  assert.equal(candidatos[0].tipologia, PEDIDO.tipologia);
});

test("tipologia longa mantém a distância por palavras e texto longo sem palavras não iguala o pedido", () => {
  const { chaves, candidatos } = prepararEntrada(PEDIDO, [
    obra("1", { tipologia: `Galpão ${"industrial ".repeat(30)}` }), obra("2", { fundacao: "!".repeat(300) }), obra("3", { tipologia: "Silo" }),
  ]);
  const [pedido, longa, , silo] = [chaves.tipologia, ...candidatos.map((c) => c.tipologia)];
  assert.equal(longa, pedido, "mesmas palavras, mesmo código");
  assert.notEqual(silo, pedido);
  assert.ok(candidatos[1].fundacao !== null && candidatos[1].fundacao.length <= LIMITE_TEXTO && !/[a-z0-9]/.test(candidatos[1].fundacao));
});

test("textos longos sem palavras só empatam quando o legado os trata como iguais (strip e casefold do texto inteiro)", () => {
  const sem = (texto: string, campo: "tipologia" | "fundacao") => {
    const { chaves, candidatos } = prepararEntrada({ ...PEDIDO, [campo]: texto }, [obra("1", { [campo]: "?".repeat(300) })]);
    return [chaves[campo], candidatos[0][campo]] as string[];
  };
  for (const campo of ["tipologia", "fundacao"] as const) {
    const [pedido, outro] = sem("!".repeat(300), campo);
    assert.notEqual(pedido, outro, "`!`*300 e `?`*300 são textos diferentes no legado");
    assert.ok(pedido.length <= LIMITE_TEXTO && outro.length <= LIMITE_TEXTO);
    assert.ok(!/[a-z0-9]/.test(pedido + outro));
  }
  const { chaves, candidatos } = prepararEntrada({ ...PEDIDO, tipologia: "!".repeat(300) }, [
    obra("1", { tipologia: `  ${"!".repeat(300)}\n` }), obra("2", { tipologia: "!" }), obra("3", { tipologia: "-".repeat(300) }),
    obra("4", { tipologia: "-" }), obra("5", { tipologia: "Ж".repeat(300) }), obra("6", { tipologia: "ж".repeat(300) }),
    obra("7", { tipologia: `${" ".repeat(300)}!` }), obra("8", { tipologia: "!".repeat(300) }),
  ]);
  const [pedido, aparado, curto, tracos, traco, maiuscula, minuscula, espacos, igual] = [chaves.tipologia, ...candidatos.map((c) => c.tipologia)];
  assert.equal(aparado, pedido, "só as bordas diferem");
  assert.equal(igual, pedido);
  assert.notEqual(curto, pedido, "`!` e `!`*300 são diferentes");
  assert.equal(espacos, "!");
  assert.equal(curto, "!");
  assert.equal(traco, "-");
  assert.notEqual(tracos, traco, "o código não pode virar o texto curto `-` de outro candidato");
  assert.notEqual(tracos, pedido);
  assert.equal(maiuscula, minuscula, "casefold iguala `Ж` e `ж`");
  assert.notEqual(maiuscula, pedido);
});

test("texto que não cabe nem codificado é RankingNaoFinito", () => {
  const muitas = Array.from({ length: 400 }, (_, i) => `palavra${i}`).join(" ");
  assert.throws(() => prepararEntrada(PEDIDO, [obra("1", { fundacao: muitas })]), RankingNaoFinito);
});
