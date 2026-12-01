import assert from "node:assert/strict";
import { test } from "node:test";
import { montarWav } from "./wav.dobles";
import { DURACAO_MAXIMA_S, extrairPcm, MENSAGEM_AUDIO_LONGO, MENSAGEM_SEM_AUDIO, MENSAGEM_WAV_INVALIDO } from "./audio";
import { ArquivoInvalido } from "./pedido";

const recusa = (mensagem: string) => (erro: unknown) => erro instanceof ArquivoInvalido && erro.message === mensagem;

test("devolve só as amostras de um WAV PCM 16 kHz, 16 bits e mono", () => {
  const pcm = Buffer.from([1, 0, 2, 0, 3, 0]);
  assert.deepEqual(extrairPcm(montarWav(pcm)), pcm);
});

test("aceita chunks extras antes de data e ignora o que vier depois do tamanho declarado", () => {
  const pcm = Buffer.from([1, 0, 2, 0]);
  const base = montarWav(pcm);
  const lista = Buffer.concat([Buffer.from("LIST", "latin1"), Buffer.from([3, 0, 0, 0]), Buffer.from([9, 9, 9, 0])]);
  const comLista = Buffer.concat([base.subarray(0, 36), lista, base.subarray(36)]);
  assert.deepEqual(extrairPcm(comLista), pcm);
  assert.deepEqual(extrairPcm(Buffer.concat([base, Buffer.from("cauda")])), pcm);
});

test("tamanho declarado maior que o arquivo (gravação sem fechamento) usa os bytes recebidos e descarta amostra incompleta", () => {
  const pcm = Buffer.from([1, 0, 2, 0, 3]);
  assert.deepEqual(extrairPcm(montarWav(pcm, { tamanhoDeclarado: 0xffffffff })), pcm.subarray(0, 4));
});

test("recusa o que não é WAV PCM 16 kHz, 16 bits e mono", () => {
  const invalidos = [
    Buffer.alloc(0), Buffer.from("OggS não é WAV"), Buffer.from(montarWav(4)).subarray(0, 30),
    montarWav(4, { formato: 3 }), montarWav(4, { canais: 2 }), montarWav(4, { taxa: 44_100 }), montarWav(4, { bits: 8 }),
  ];
  for (const wav of invalidos) assert.throws(() => extrairPcm(wav), recusa(MENSAGEM_WAV_INVALIDO));
  const semData = montarWav(4).subarray(0, 36);
  assert.throws(() => extrairPcm(semData), recusa(MENSAGEM_WAV_INVALIDO));
});

test("recusa data antes de fmt", () => {
  const base = montarWav(4);
  const dataPrimeiro = Buffer.concat([base.subarray(0, 12), base.subarray(36), base.subarray(12, 36)]);
  assert.throws(() => extrairPcm(dataPrimeiro), recusa(MENSAGEM_WAV_INVALIDO));
});

test("WAV sem amostras é áudio ausente", () => {
  assert.throws(() => extrairPcm(montarWav(0)), recusa(MENSAGEM_SEM_AUDIO));
});

test("5 minutos exatos passam e 1 amostra a mais é recusada", () => {
  const limite = DURACAO_MAXIMA_S * 16_000 * 2;
  assert.equal(extrairPcm(montarWav(limite)).length, limite);
  assert.throws(() => extrairPcm(montarWav(limite + 2)), recusa(MENSAGEM_AUDIO_LONGO));
});
