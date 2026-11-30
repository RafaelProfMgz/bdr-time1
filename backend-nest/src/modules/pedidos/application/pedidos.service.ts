import { validarArquivo, validarAudio } from "../domain/pedido";
import type { Processamento, TextoDoPedido } from "./portas";

export class PedidosService {
  constructor(private readonly processamento: Processamento) {}

  lerArquivo(nome: string, conteudo: Buffer): Promise<TextoDoPedido> {
    const extensao = validarArquivo(nome, conteudo.length);
    return this.processamento.texto(extensao, conteudo);
  }

  transcrever(conteudo: Buffer): Promise<TextoDoPedido> {
    validarAudio(conteudo.length);
    return this.processamento.transcrever(conteudo);
  }
}
