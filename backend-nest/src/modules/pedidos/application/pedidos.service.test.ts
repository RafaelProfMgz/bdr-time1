import assert from "node:assert/strict";
import { test } from "node:test";
import { ArquivoInvalido, TAMANHO_MAXIMO } from "../domain/pedido";
import { PedidosService } from "./pedidos.service";
import type { Processamento } from "./portas";

function processamentoFalso() {
  const chamadas: unknown[][] = [];
  const processamento: Processamento = {
    texto: async (extensao, conteudo) => { chamadas.push(["texto", extensao, conteudo.length]); return { texto: "lido" }; },
    transcrever: async (conteudo) => { chamadas.push(["transcrever", conteudo.length]); return { texto: "falado" }; },
  };
  return { chamadas, servico: new PedidosService(processamento) };
}

test("encaminha o arquivo validado com a extensão em minúsculas", async () => {
  const { chamadas, servico } = processamentoFalso();
  assert.deepEqual(await servico.lerArquivo("Pedido.CSV", Buffer.from("a;b")), { texto: "lido" });
  assert.deepEqual(chamadas, [["texto", ".csv", 3]]);
});

test("não chama o processamento com arquivo ou áudio inválido", async () => {
  const { chamadas, servico } = processamentoFalso();
  assert.throws(() => servico.lerArquivo("a.docx", Buffer.from("x")), ArquivoInvalido);
  assert.throws(() => servico.lerArquivo("a.txt", Buffer.alloc(TAMANHO_MAXIMO + 1)), ArquivoInvalido);
  assert.throws(() => servico.transcrever(Buffer.alloc(0)), { message: "Nenhum áudio recebido." });
  assert.deepEqual(chamadas, []);
});

test("encaminha o áudio", async () => {
  const { chamadas, servico } = processamentoFalso();
  assert.deepEqual(await servico.transcrever(Buffer.from("abc")), { texto: "falado" });
  assert.deepEqual(chamadas, [["transcrever", 3]]);
});
