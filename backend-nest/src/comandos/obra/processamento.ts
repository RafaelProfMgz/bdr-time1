import { ProcessamentoIndisponivel } from "./erros";

/** O serviço recusou a entrada (HTTP 422) com a mensagem do legado. */
export class ArquivoRecusado extends Error {}

export interface ConfigProcessamento {
  url: string | undefined;
  timeoutMs: number;
}

export const LIMITE_ARQUIVO_BYTES = 10 * 1024 * 1024;
const MAX_RESPOSTA_BYTES = 262_144;
const MAX_DETALHE = 500;
/** Mensagem do serviço para PDF só de imagem: o legado deixava o documento lido, sem texto (precisa de OCR). */
export const PDF_SEM_TEXTO = /não tem texto selecionável/i;

export interface LeitorDeTexto {
  texto(extensao: string, conteudo: Buffer): Promise<string>;
}

/** Cliente de `POST /v1/texto` do serviço privado `services/processamento`. Nada do arquivo vai a outro destino e nada é logado. */
export class ProcessamentoHttp implements LeitorDeTexto {
  constructor(private readonly config: ConfigProcessamento, private readonly http: typeof fetch = fetch) {}

  async texto(extensao: string, conteudo: Buffer): Promise<string> {
    const { url, timeoutMs } = this.config;
    if (!url) throw new ProcessamentoIndisponivel("PROCESSAMENTO_URL não configurada");
    if (conteudo.length > LIMITE_ARQUIVO_BYTES) throw new ArquivoRecusado("arquivo maior que 10 MB (limite do serviço de processamento)");
    const formulario = new FormData();
    formulario.append("arquivo", new Blob([new Uint8Array(conteudo)]), `arquivo${extensao}`);
    let resposta: Response;
    let corpo: unknown;
    try {
      resposta = await this.http(new URL("v1/texto", url), {
        method: "POST", body: formulario, signal: AbortSignal.timeout(timeoutMs), redirect: "error",
      });
      const bytes = Buffer.from(await resposta.arrayBuffer());
      if (bytes.length > MAX_RESPOSTA_BYTES * 8) throw new Error("resposta acima do limite");
      try {
        corpo = JSON.parse(bytes.toString("utf8")) as unknown;
      } catch {
        corpo = null;
      }
    } catch (erro) {
      throw new ProcessamentoIndisponivel(erro instanceof Error && erro.name === "TimeoutError" ? "tempo esgotado" : "serviço inacessível");
    }
    if (resposta.status === 422) {
      const detalhe = (corpo as { detail?: unknown } | null)?.detail;
      if (typeof detalhe === "string" && detalhe && detalhe.length <= MAX_DETALHE) throw new ArquivoRecusado(detalhe);
      throw new ProcessamentoIndisponivel("422 fora do contrato");
    }
    const texto = (corpo as { texto?: unknown } | null)?.texto;
    if (!resposta.ok || typeof texto !== "string") throw new ProcessamentoIndisponivel(`resposta inesperada (HTTP ${resposta.status})`);
    return texto;
  }
}
