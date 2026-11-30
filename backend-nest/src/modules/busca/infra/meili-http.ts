import type { Config } from "../../../infra/config/config";
import { logger } from "../../../infra/logging/log";
import type { Meili } from "../application/portas";
import { BuscaIndisponivel, type Indice } from "../domain/busca";

const SUFIXOS: Record<Indice, string> = {
  itens: "", textos: "_textos", obras: "_obras", orcamentos: "_orcamentos", historico: "_historico",
};

export interface MeiliConfig {
  url?: string;
  chave?: string;
  prefixo: string;
}

type ContextoJson = { source?: string };

/** Inteiros além de 2^53 chegam como `bigint`: `JSON.parse` comum os arredondaria em silêncio. */
function lerJson(texto: string): unknown {
  return JSON.parse(texto, (_chave, valor: unknown, contexto?: ContextoJson) =>
    typeof valor === "number" && !Number.isSafeInteger(valor) && contexto?.source && /^-?\d+$/.test(contexto.source)
      ? BigInt(contexto.source) : valor);
}

export class MeiliHttp implements Meili {
  constructor(
    private readonly config: () => MeiliConfig,
    readonly timeout: number,
    private readonly http: typeof fetch = fetch,
  ) {}

  async buscar(indice: Indice, corpo: Record<string, unknown>): Promise<Record<string, unknown>> {
    const { url, chave, prefixo } = this.config();
    if (!url || !chave) {
      logger.warn("Meilisearch sem configuração", "Busca");
      throw new BuscaIndisponivel();
    }
    const inicio = performance.now();
    try {
      const resposta = await this.http(`${url}/indexes/${prefixo}${SUFIXOS[indice]}/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(this.timeout),
        redirect: "error",
      });
      if (!resposta.ok) {
        await resposta.body?.cancel();
        throw new Error(`HTTP ${resposta.status}`);
      }
      const resultado = lerJson(await resposta.text());
      if (typeof resultado !== "object" || resultado === null || Array.isArray(resultado)) {
        throw new Error("resposta que não é um objeto");
      }
      return resultado as Record<string, unknown>;
    } catch (erro) {
      logger.warn({
        message: "Falha ao consultar o Meilisearch", indice,
        motivo: erro instanceof Error ? (erro.name === "TimeoutError" ? "timeout" : erro.message) : "desconhecido",
        duration_ms: Math.round(performance.now() - inicio),
      }, "Busca");
      throw new BuscaIndisponivel();
    }
  }
}

/** O prazo vem de `meiliTimeoutMs` (padrão 5 s, o do legado), independente de `DEPENDENCY_TIMEOUT_MS`. */
export function criarMeiliHttp(
  config: Pick<Config, "meiliUrl" | "meiliSearchKey" | "meiliIndexPrefix" | "meiliTimeoutMs">, http: typeof fetch = fetch,
) {
  const meili: MeiliConfig = {
    url: config.meiliUrl?.replace(/\/+$/, ""), chave: config.meiliSearchKey, prefixo: config.meiliIndexPrefix,
  };
  return new MeiliHttp(() => meili, config.meiliTimeoutMs, http);
}
