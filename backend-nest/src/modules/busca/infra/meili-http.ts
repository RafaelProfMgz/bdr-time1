import { logger } from "../../../infra/logging/log";
import type { Meili } from "../application/portas";
import { BuscaIndisponivel, type Indice } from "../domain/busca";
import type { MeiliConfig } from "./meili-config";

const SUFIXOS: Record<Indice, string> = {
  itens: "", textos: "_textos", obras: "_obras", orcamentos: "_orcamentos", historico: "_historico",
};

export class MeiliHttp implements Meili {
  constructor(
    private readonly config: () => MeiliConfig,
    private readonly timeout: number,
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
      const resultado: unknown = await resposta.json();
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
