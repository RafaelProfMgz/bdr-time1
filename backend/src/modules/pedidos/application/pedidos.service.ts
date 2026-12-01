import { extrairPcm, MENSAGEM_SEM_FALA } from "../domain/audio";
import { ArquivoInvalido, validarArquivo, validarAudio } from "../domain/pedido";
import type { Processamento, TextoDoPedido, Transcritor } from "./portas";

export class PedidosService {
  constructor(private readonly processamento: Processamento, private readonly transcritor: Transcritor) {}

  lerArquivo(nome: string, conteudo: Buffer): Promise<TextoDoPedido> {
    const extensao = validarArquivo(nome, conteudo.length);
    return this.processamento.texto(extensao, conteudo);
  }

  transcrever(conteudo: Buffer): Promise<TextoDoPedido> {
    validarAudio(conteudo.length);
    const pcm = extrairPcm(conteudo);
    return this.transcritor.transcrever(pcm).then((texto) => {
      const limpo = texto.trim();
      if (!limpo) throw new ArquivoInvalido(MENSAGEM_SEM_FALA);
      return { texto: limpo };
    });
  }
}
