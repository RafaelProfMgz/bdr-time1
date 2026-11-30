import { logger } from "../../infra/logging/log";
import { ErroDeSintaxe } from "./argumentos";
import { ErroDeUso } from "./erros";

/** Saída de erro e código de saída do comando: 2 sintaxe, 1 uso ou falha, 0 sucesso. */
export async function executar(contexto: string, uso: string, rodar: () => Promise<number | void>): Promise<void> {
  try {
    const codigo = await rodar();
    if (codigo) process.exitCode = codigo;
  } catch (erro) {
    if (erro instanceof ErroDeSintaxe) {
      console.error(`${uso}\n${erro.message}`);
      process.exitCode = 2;
    } else if (erro instanceof ErroDeUso) {
      console.error(erro.message);
      process.exitCode = 1;
    } else {
      logger.error(erro instanceof Error ? `${erro.constructor.name}: ${erro.message}` : "Falha inesperada", undefined, contexto);
      process.exitCode = 1;
    }
  }
}
