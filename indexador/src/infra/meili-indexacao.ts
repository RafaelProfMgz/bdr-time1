import { MeiliErro, type Indices, type Meili } from "../application/portas";
import { INDICES, SUFIXOS, type Indice } from "../domain/indices";

export interface MeiliIndexacaoConfig {
  url: string;
  chave: string;
  timeoutMs: number;
  /** Prazo para uma tarefa de escrita terminar. */
  prazoTarefaMs?: number;
  esperaTarefaMs?: number;
}

/** Cliente `fetch` do Meilisearch com a chave de escrita (índice `uid`). */
export class MeiliIndexacaoHttp implements Meili {
  readonly caminhoIndice: string;

  constructor(
    private readonly config: MeiliIndexacaoConfig, readonly uid: string, private readonly http: typeof fetch = fetch,
  ) {
    this.caminhoIndice = `/indexes/${uid}`;
  }

  async requisicao(metodo: string, caminho: string, dados?: unknown): Promise<Record<string, unknown>> {
    let resposta: Response;
    try {
      resposta = await this.http(`${this.config.url}${caminho}`, {
        method: metodo,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.config.chave}` },
        body: dados === undefined ? undefined : JSON.stringify(dados),
        signal: AbortSignal.timeout(this.config.timeoutMs),
        redirect: "error",
      });
    } catch {
      throw new MeiliErro("Falha de comunicação com o Meilisearch");
    }
    if (!resposta.ok) {
      await resposta.body?.cancel();
      throw new MeiliErro(`Meilisearch respondeu HTTP ${resposta.status}`, resposta.status === 404);
    }
    let resultado: unknown;
    try {
      resultado = await resposta.json();
    } catch {
      throw new MeiliErro("Falha de comunicação com o Meilisearch");
    }
    if (typeof resultado !== "object" || resultado === null || Array.isArray(resultado)) {
      throw new MeiliErro("Resposta inválida do Meilisearch");
    }
    return resultado as Record<string, unknown>;
  }

  async escrever(metodo: string, caminho: string, dados?: unknown): Promise<void> {
    const tarefa = (await this.requisicao(metodo, caminho, dados)).taskUid;
    if (typeof tarefa !== "number") throw new MeiliErro("Identificador de tarefa ausente no Meilisearch");
    const prazo = Date.now() + (this.config.prazoTarefaMs ?? 60_000);
    while (Date.now() < prazo) {
      const status = (await this.requisicao("GET", `/tasks/${tarefa}`)).status;
      if (status === "succeeded") return;
      if (status !== "enqueued" && status !== "processing") throw new MeiliErro(`Tarefa ${tarefa} do Meilisearch falhou`);
      await new Promise((resolver) => setTimeout(resolver, this.config.esperaTarefaMs ?? 250));
    }
    throw new MeiliErro(`Tempo esgotado aguardando a tarefa ${tarefa} do Meilisearch`);
  }
}

export function criarIndices(config: MeiliIndexacaoConfig, prefixo: string, http: typeof fetch = fetch): Indices {
  const url = config.url.replace(/\/+$/, "");
  return Object.fromEntries(INDICES.map((indice: Indice) => [
    indice, new MeiliIndexacaoHttp({ ...config, url }, `${prefixo}${SUFIXOS[indice]}`, http),
  ])) as unknown as Indices;
}
