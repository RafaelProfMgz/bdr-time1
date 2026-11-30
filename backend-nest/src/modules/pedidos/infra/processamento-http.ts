import { logger } from "../../../infra/logging/log";
import type { ConfigProcessamento, Processamento, TextoDoPedido } from "../application/portas";
import { ArquivoInvalido, ProcessamentoIndisponivel } from "../domain/pedido";

const MAX_RESPOSTA_BYTES = 262_144;
const MAX_DETALHE = 500;

export class ProcessamentoHttp implements Processamento {
  constructor(private readonly config: ConfigProcessamento, private readonly http: typeof fetch = fetch) {}

  texto(extensao: string, conteudo: Buffer) {
    return this.enviar("v1/texto", "arquivo", `arquivo${extensao}`, conteudo, this.config.timeoutTextoMs);
  }

  transcrever(conteudo: Buffer) {
    return this.enviar("v1/transcricao", "audio", "audio", conteudo, this.config.timeoutTranscricaoMs);
  }

  private async enviar(
    caminho: string, campo: string, nome: string, conteudo: Buffer, timeoutMs: number,
  ): Promise<TextoDoPedido> {
    const { url } = this.config;
    if (!url) {
      logger.warn("Serviço de processamento sem configuração", "Pedidos");
      throw new ProcessamentoIndisponivel();
    }
    const formulario = new FormData();
    formulario.append(campo, new Blob([new Uint8Array(conteudo)]), nome);
    const inicio = performance.now();
    try {
      const resposta = await this.http(new URL(caminho, url), {
        method: "POST",
        body: formulario,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "error",
      });
      const corpo = await lerCorpo(resposta);
      if (resposta.status === 422) return recusar(corpo);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      const texto = (corpo as { texto?: unknown } | null)?.texto;
      if (typeof texto !== "string") throw new Error("resposta fora do contrato");
      return { texto };
    } catch (erro) {
      if (erro instanceof ArquivoInvalido) throw erro;
      logger.warn({
        message: "Falha ao consultar o serviço de processamento", caminho,
        motivo: erro instanceof Error ? (erro.name === "TimeoutError" ? "timeout" : erro.message) : "desconhecido",
        duration_ms: Math.round(performance.now() - inicio),
      }, "Pedidos");
      throw new ProcessamentoIndisponivel();
    }
  }
}

async function lerCorpo(resposta: Response): Promise<unknown> {
  const bytes = Buffer.from(await resposta.arrayBuffer());
  if (bytes.length > MAX_RESPOSTA_BYTES) throw new Error("resposta acima do limite");
  try {
    return JSON.parse(bytes.toString("utf8")) as unknown;
  } catch {
    return null;
  }
}

function recusar(corpo: unknown): never {
  const detalhe = (corpo as { detail?: unknown } | null)?.detail;
  if (typeof detalhe === "string" && detalhe && detalhe.length <= MAX_DETALHE) throw new ArquivoInvalido(detalhe);
  throw new Error("422 fora do contrato");
}
