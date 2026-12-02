import type { ConfigIndexador } from "../config";
import type { Indexador, Saida } from "./indexador";
import { ErroTransitorio } from "./portas";

/** Trava de instância única. Quem a obtém é o único indexador rodando contra o banco. */
export interface Trava {
  /** Tenta obter a trava sem esperar. */
  tentar(): Promise<boolean>;
  liberar(): Promise<void>;
  /** A conexão que sustenta a trava caiu: o processo não pode mais afirmar que é o único. */
  perdida(): boolean;
}

export type Esperar = (ms: number, parada: AbortSignal) => Promise<void>;

export const esperaPadrao: Esperar = (ms, parada) => new Promise((resolver) => {
  if (parada.aborted) return resolver();
  const fim = () => {
    clearTimeout(temporizador);
    parada.removeEventListener("abort", fim);
    resolver();
  };
  const temporizador = setTimeout(fim, ms);
  parada.addEventListener("abort", fim);
});

export const SAIDA_OK = 0;
export const SAIDA_FALHA = 1;

/**
 * Roda o indexador em `--uma-vez` ou em `--intervalo`, sempre sob a trava de instância única, e encerra de
 * forma graciosa: `parar()` deixa terminar o lote em andamento e não inicia outro.
 */
export class Executor {
  private readonly parada = new AbortController();

  constructor(
    private readonly indexador: Indexador,
    private readonly trava: Trava,
    private readonly config: Pick<ConfigIndexador, "modo" | "reindexar" | "execucao" | "prefixo">,
    private readonly saida: Saida,
    private readonly esperar: Esperar = esperaPadrao,
  ) {}

  parar() {
    this.parada.abort();
  }

  private get seguir() {
    return !this.parada.signal.aborted && !this.trava.perdida();
  }

  /** Devolve o código de saída do processo. Falha que não é de dependência é relançada. */
  async executar(): Promise<number> {
    const { modo, reindexar, execucao, prefixo } = this.config;
    this.saida.log(`Indexador: modo ${modo}, prefixo ${prefixo}, execução ${execucao.tipo}${reindexar ? ", reindexar" : ""}`);
    if (execucao.tipo === "uma-vez") {
      if (!this.seguir) return SAIDA_OK;
      if (!(await this.trava.tentar())) {
        this.saida.log("Outra instância do indexador está em execução; nada a fazer");
        return SAIDA_OK;
      }
      try {
        await this.ciclo();
        return SAIDA_OK;
      } catch (erro) {
        if (!(erro instanceof ErroTransitorio)) throw erro;
        this.saida.warn(`Indexação interrompida: ${erro.message}`);
        return SAIDA_FALHA;
      } finally {
        await this.trava.liberar();
      }
    }
    while (this.seguir) {
      if (await this.trava.tentar()) {
        try {
          await this.ciclo();
        } catch (erro) {
          if (!(erro instanceof ErroTransitorio)) throw erro;
          this.saida.warn(`Indexação adiada: ${erro.message}`);
        } finally {
          await this.trava.liberar();
        }
      } else {
        this.saida.log("Outra instância do indexador está em execução; tentarei no próximo intervalo");
      }
      if (this.seguir) await this.esperar(execucao.segundos * 1000, this.parada.signal);
    }
    return SAIDA_OK;
  }

  private async ciclo() {
    const { modo, reindexar } = this.config;
    if (modo === "homologacao") {
      this.saida.log(`Índice de homologação reconstruído: ${JSON.stringify(await this.indexador.homologar())}`);
    } else if (reindexar) {
      this.saida.log(`Índices em dia: ${JSON.stringify(await this.indexador.reindexar())}`);
    } else {
      const total = await this.indexador.drenar(() => this.seguir);
      this.saida.log(`Ciclo concluído: ${total} registros processados`);
    }
    if (this.trava.perdida()) throw new Error("A trava de instância única foi perdida durante o ciclo");
  }
}
