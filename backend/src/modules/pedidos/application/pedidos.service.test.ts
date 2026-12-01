import assert from "node:assert/strict";
import { test } from "node:test";
import { MENSAGEM_AUDIO_LONGO, MENSAGEM_SEM_FALA, MENSAGEM_WAV_INVALIDO } from "../domain/audio";
import { ArquivoInvalido, TAMANHO_MAXIMO, TranscricaoIndisponivel } from "../domain/pedido";
import { montarWav, processamentoFalso, transcritorFalso } from "./dobles";
import { PedidosService } from "./pedidos.service";
import type { Processamento } from "./portas";

function servicoComTexto() {
  const chamadas: unknown[][] = [];
  const processamento: Processamento = {
    texto: async (extensao, conteudo) => { chamadas.push(["texto", extensao, conteudo.length]); return { texto: "lido" }; },
  };
  return { chamadas, servico: new PedidosService(processamento, transcritorFalso().transcritor) };
}

test("encaminha o arquivo validado com a extensão em minúsculas", async () => {
  const { chamadas, servico } = servicoComTexto();
  assert.deepEqual(await servico.lerArquivo("Pedido.CSV", Buffer.from("a;b")), { texto: "lido" });
  assert.deepEqual(chamadas, [["texto", ".csv", 3]]);
});

test("não chama o processamento com arquivo inválido", () => {
  const { chamadas, servico } = servicoComTexto();
  assert.throws(() => servico.lerArquivo("a.docx", Buffer.from("x")), ArquivoInvalido);
  assert.throws(() => servico.lerArquivo("a.txt", Buffer.alloc(TAMANHO_MAXIMO + 1)), ArquivoInvalido);
  assert.deepEqual(chamadas, []);
});

test("envia só o PCM ao transcritor e devolve o texto sem espaços nas pontas", async () => {
  const { chamadas, transcritor } = transcritorFalso("  Silo metálico \n");
  const servico = new PedidosService(processamentoFalso(), transcritor);
  const pcm = Buffer.from([1, 0, 2, 0]);
  assert.deepEqual(await servico.transcrever(montarWav(pcm)), { texto: "Silo metálico" });
  assert.deepEqual(chamadas, [pcm]);
});

test("não chama o transcritor com áudio vazio, fora do formato ou longo demais", () => {
  const { chamadas, transcritor } = transcritorFalso();
  const servico = new PedidosService(processamentoFalso(), transcritor);
  assert.throws(() => servico.transcrever(Buffer.alloc(0)), { message: "Nenhum áudio recebido." });
  assert.throws(() => servico.transcrever(Buffer.from("webm")), { message: MENSAGEM_WAV_INVALIDO });
  assert.throws(() => servico.transcrever(montarWav(300 * 32_000 + 2)), { message: MENSAGEM_AUDIO_LONGO });
  assert.deepEqual(chamadas, []);
});

test("texto vazio do transcritor é 422 de falta de fala, nunca texto vazio", async () => {
  for (const texto of ["", "  \n"]) {
    const servico = new PedidosService(processamentoFalso(), transcritorFalso(texto).transcritor);
    await assert.rejects(servico.transcrever(montarWav(4)), { name: "Error", message: MENSAGEM_SEM_FALA });
    await assert.rejects(servico.transcrever(montarWav(4)), ArquivoInvalido);
  }
});

test("a indisponibilidade do provedor segue como TranscricaoIndisponivel", async () => {
  const servico = new PedidosService(processamentoFalso(), transcritorFalso(new TranscricaoIndisponivel()).transcritor);
  await assert.rejects(servico.transcrever(montarWav(4)), TranscricaoIndisponivel);
});
