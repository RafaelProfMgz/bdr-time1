import { TranscricaoIndisponivel } from "../domain/pedido";
export { montarWav } from "../domain/wav.dobles";
import type { Processamento, Transcritor } from "./portas";

export function processamentoFalso(): Processamento {
  return { texto: async () => ({ texto: "lido" }) };
}

export function transcritorFalso(resposta: string | Error = "falado") {
  const chamadas: Buffer[] = [];
  const transcritor: Transcritor = {
    transcrever: async (pcm) => {
      chamadas.push(pcm);
      if (resposta instanceof Error) throw resposta;
      return resposta;
    },
  };
  return { chamadas, transcritor };
}

export const transcritorIndisponivel = () => transcritorFalso(new TranscricaoIndisponivel());
