import type { BeforeApplicationShutdown, OnApplicationBootstrap } from "@nestjs/common";
import { Consumidor } from "./consumidor";
import type { Fila } from "./fila";
import { criarHandlers, processarMensagem } from "./mensagem";
import { logger } from "../infra/logging/log";

export class WorkerService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly consumidor: Consumidor;
  private laco?: Promise<void>;

  constructor(fila: Fila, esperaAposErroMs?: number) {
    const log = { log: (mensagem: string) => logger.log(mensagem, "Worker"),
      error: (mensagem: string) => logger.error(mensagem, undefined, "Worker") };
    const handlers = criarHandlers(log.log);
    this.consumidor = new Consumidor(fila, (corpo) => processarMensagem(corpo, handlers), log, esperaAposErroMs);
  }

  onApplicationBootstrap() {
    logger.log("Worker iniciado", "Worker");
    this.laco = this.consumidor.executar().catch((erro: unknown) => {
      logger.error(erro instanceof Error ? erro.message : "Falha no worker", undefined, "Worker");
      process.exitCode = 1;
      process.kill(process.pid, "SIGTERM");
    });
  }

  async beforeApplicationShutdown() {
    logger.log("Encerrando após a mensagem atual", "Worker");
    this.consumidor.parar();
    await this.laco;
  }
}
