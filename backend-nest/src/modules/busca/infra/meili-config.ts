import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "../../../infra/config/config";

export interface MeiliConfig {
  url?: string;
  chave?: string;
  prefixo: string;
}

export const MEILI_CONFIG = Symbol("MEILI_CONFIG");

const DIRETORIO_CHAVES = "/run/traco-meili";

function lerArquivo(diretorio: string, nome: string) {
  try {
    return readFileSync(join(diretorio, nome), "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * A URL vem da configuração da aplicação. A chave de busca e o prefixo dos índices seguem o
 * legado (`MEILI_SEARCH_KEY` ou o arquivo `meili_search_key` do diretório de segredos, e `MEILI_INDEX`),
 * porque `src/infra/config/` ainda não expõe esses campos.
 */
export function lerMeiliConfig(config: Pick<Config, "meiliUrl">, env: NodeJS.ProcessEnv = process.env): () => MeiliConfig {
  const prefixo = env.MEILI_INDEX?.trim() || "traco_itens";
  if (!/^[A-Za-z0-9_-]+$/.test(prefixo)) throw new Error("MEILI_INDEX deve conter só letras, números, _ e -");
  const diretorio = env.MEILI_SECRETS_DIR ?? DIRETORIO_CHAVES;
  let chave = env.MEILI_SEARCH_KEY?.trim() || undefined;
  return () => {
    chave ??= lerArquivo(diretorio, "meili_search_key");
    return { url: config.meiliUrl?.replace(/\/+$/, ""), chave, prefixo };
  };
}
