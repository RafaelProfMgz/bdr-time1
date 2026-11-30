import { readFileSync } from "node:fs";
import type { Config } from "../../infra/config/config";
import type { Modo } from "./application/indexador";
import { INDICES, SUFIXOS } from "./domain/indices";

export const INDEXADOR_NEST_ATIVO = "INDEXADOR_NEST_ATIVO";
/** Mesmo volume do indexador legado (`meili-indexacao`), montado em `/run/traco-meili`. */
export const MEILI_INDEX_KEY_FILE = "/run/traco-meili/meili_index_key";
const PREFIXO = /^[A-Za-z0-9_-]+$/;

export type Comando = "continuo" | "reindexar";

export interface ConfigIndexacao {
  modo: Modo;
  comando: Comando;
  prefixo: string;
  meiliUrl: string;
  meiliChave: string;
  meiliTimeoutMs: number;
  database: { host: string; port: number; database: string; user: string; password: string; max: number };
}

/** Desligado por padrão: o indexador legado continua dono dos marcadores até a troca. */
export function indexadorAtivo(env: NodeJS.ProcessEnv = process.env) {
  const valor = env[INDEXADOR_NEST_ATIVO]?.trim().toLowerCase();
  if (!valor || valor === "false") return false;
  if (valor === "true") return true;
  throw new Error(`${INDEXADOR_NEST_ATIVO} aceita apenas true ou false`);
}

function chaveDeEscrita(env: NodeJS.ProcessEnv, arquivo: string) {
  let chave = env.MEILI_INDEX_KEY?.trim();
  if (!chave) {
    try {
      chave = readFileSync(arquivo, "utf8").trim();
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new Error("Não foi possível ler o arquivo da chave de indexação do Meilisearch");
      }
    }
  }
  if (!chave) throw new Error("MEILI_INDEX_KEY (ou o arquivo da chave de indexação) é obrigatório");
  if (/[\x00-\x20\x7f]/.test(chave)) throw new Error("MEILI_INDEX_KEY contém caracteres inválidos");
  return chave;
}

/** Dois prefixos colidem se algum índice de um tem o mesmo nome que algum índice do outro. */
export function prefixosColidem(a: string, b: string) {
  const nomes = (prefixo: string) => INDICES.map((indice) => `${prefixo}${SUFIXOS[indice]}`);
  const doB = new Set(nomes(b));
  return nomes(a).some((nome) => doB.has(nome));
}

/**
 * URL, prefixo ativo, prazo e banco vêm de `infra/config`. A chave de escrita e o papel dono do banco (o
 * `migration_url` do legado, que enxerga todas as empresas) são exclusivos do indexador.
 * `INDEXADOR_NEST_PREFIXO` diferente de `MEILI_INDEX` liga o modo de homologação: índices separados, marcadores intactos.
 */
export function lerConfigIndexacao(
  config: Pick<Config, "meiliUrl" | "meiliIndexPrefix" | "meiliTimeoutMs" | "database">,
  env: NodeJS.ProcessEnv = process.env, arquivoChave = MEILI_INDEX_KEY_FILE,
): ConfigIndexacao {
  if (!config.meiliUrl) throw new Error("MEILI_URL é obrigatório para o indexador");
  const usuario = env.INDEXADOR_DB_USER?.trim() || env.DB_USER?.trim();
  const senha = env.INDEXADOR_DB_PASSWORD || env.DB_PASSWORD;
  if (!usuario || !senha) throw new Error("INDEXADOR_DB_USER e INDEXADOR_DB_PASSWORD (ou DB_USER e DB_PASSWORD) são obrigatórios");
  if (usuario === config.database.user) throw new Error("O indexador exige o papel dono do banco, não o papel de runtime da API");
  const informado = env.INDEXADOR_NEST_PREFIXO?.trim();
  if (informado && !PREFIXO.test(informado)) throw new Error("INDEXADOR_NEST_PREFIXO aceita apenas letras, números, _ e -");
  const homologacao = !!informado && informado !== config.meiliIndexPrefix;
  if (homologacao && prefixosColidem(informado, config.meiliIndexPrefix)) {
    throw new Error("INDEXADOR_NEST_PREFIXO colide com os índices ativos");
  }
  const comando = (env.INDEXADOR_NEST_COMANDO?.trim() || "continuo") as Comando;
  if (!["continuo", "reindexar"].includes(comando)) throw new Error("INDEXADOR_NEST_COMANDO aceita apenas continuo ou reindexar");
  return {
    modo: homologacao ? "homologacao" : "ativo", comando,
    prefixo: homologacao ? informado : config.meiliIndexPrefix,
    meiliUrl: config.meiliUrl, meiliChave: chaveDeEscrita(env, arquivoChave), meiliTimeoutMs: config.meiliTimeoutMs,
    database: { ...config.database, user: usuario, password: senha, max: 2 },
  };
}
