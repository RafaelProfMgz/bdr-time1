import type { Fila, MensagemFila } from "./fila";
import { ErroMensagem } from "./mensagem";

export interface Log {
  log(mensagem: string): void;
  error(mensagem: string): void;
}

export class Consumidor {
  private ativo = true;
  private acordar?: () => void;

  constructor(
    private readonly fila: Fila,
    private readonly processar: (corpo: string) => Promise<void>,
    private readonly log: Log,
    private readonly esperaAposErroMs = 5000,
  ) {}

  parar() {
    this.ativo = false;
    this.acordar?.();
  }

  async executar() {
    while (this.ativo) {
      let mensagens: MensagemFila[];
      try {
        mensagens = await this.fila.receber();
      } catch (erro) {
        this.log.error(`Falha ao buscar mensagens: ${descrever(erro)}`);
        await this.dormir(this.esperaAposErroMs);
        continue;
      }
      for (const mensagem of mensagens) await this.tratar(mensagem);
    }
  }

  private async tratar(mensagem: MensagemFila) {
    try {
      await this.processar(mensagem.corpo);
    } catch (erro) {
      const motivo = erro instanceof ErroMensagem ? erro.codigo : "falha_no_handler";
      const tamanho = Buffer.byteLength(mensagem.corpo);
      this.log.error(`Falha ao processar mensagem ${mensagem.id ?? "None"} (corpo de ${tamanho} bytes): ${motivo}`);
      return;
    }
    try {
      await this.fila.apagar(mensagem.recibo);
    } catch (erro) {
      this.log.error(`Falha ao apagar mensagem ${mensagem.id ?? "None"}: ${descrever(erro)}`);
    }
  }

  private dormir(ms: number) {
    return new Promise<void>((resolve) => {
      const acordar = () => {
        clearTimeout(timer);
        this.acordar = undefined;
        resolve();
      };
      const timer = setTimeout(acordar, ms);
      this.acordar = acordar;
    });
  }
}

function descrever(erro: unknown) {
  return erro instanceof Error ? erro.message : String(erro);
}
