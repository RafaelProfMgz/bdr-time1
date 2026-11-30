import type { Fila, MensagemFila } from "./fila";

export class FilaFalsa implements Fila {
  readonly apagadas: string[] = [];
  recebimentos = 0;
  private readonly lotes: Array<MensagemFila[] | Error | (() => Promise<MensagemFila[]>)>;

  constructor(lotes: FilaFalsa["lotes"], private readonly aoEsgotar: () => void = () => {}) {
    this.lotes = [...lotes];
  }

  async receber() {
    this.recebimentos += 1;
    const proximo = this.lotes.shift();
    if (proximo === undefined) {
      this.aoEsgotar();
      await new Promise((resolve) => setImmediate(resolve));
      return [];
    }
    if (proximo instanceof Error) throw proximo;
    return typeof proximo === "function" ? proximo() : proximo;
  }

  async apagar(recibo: string) {
    this.apagadas.push(recibo);
  }
}

export function mensagem(corpo: unknown, recibo = "r1", id = "m1"): MensagemFila {
  return { id, recibo, corpo: typeof corpo === "string" ? corpo : JSON.stringify(corpo) };
}
