import { readFileSync } from "node:fs";
import type { Modo } from "./application/indexador";
import { INDICES, SUFIXOS } from "./domain/indices";

/** Volume com a chave de escrita do Meilisearch, montado só neste contêiner. */
export const MEILI_INDEX_KEY_FILE = "/run/traco-meili/meili_index_key";
const PREFIXO = /^[A-Za-z0-9_-]+$/;
const INTERVALO_MAX_SEGUNDOS = 86_400;

export type Execucao = { tipo: "uma-vez" } | { tipo: "intervalo"; segundos: number };

export interface ConfigIndexador {
  modo: Modo;
  /** `reindexar` esvazia os índices, marca tudo como pendente e processa até acabar. */
  reindexar: boolean;
  execucao: Execucao;
  prefixo: string;
  meiliUrl: string;
  meiliChave: string;
  meiliTimeoutMs: number;
  database: { host: string; port: number; database: string; user: string; password: string; max: number };
}

export const USO = `Uso: indexador (--uma-vez | --intervalo <segundos>) [--reindexar]

  --uma-vez              processa o que está pendente e sai (tarefa agendada)
  --intervalo <segundos> processa, espera e repete até receber SIGTERM ou SIGINT
  --reindexar            com --uma-vez: refaz todos os índices do zero

Ambiente: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD (papel traco_indexador),
MEILI_URL, MEILI_INDEX_KEY (ou o arquivo ${MEILI_INDEX_KEY_FILE}), MEILI_INDEX, MEILI_TIMEOUT_MS,
INDEXADOR_PREFIXO (índice de homologação, só com --uma-vez).`;

function texto(env: NodeJS.ProcessEnv, nome: string) {
  const valor = env[nome]?.trim();
  if (!valor) throw new Error(`${nome} é obrigatório`);
  return valor;
}

function inteiro(valor: string | undefined, nome: string, padrao: number, minimo: number, maximo: number) {
  if (valor === undefined || valor.trim() === "") return padrao;
  const invalido = new Error(`${nome} deve ser um inteiro entre ${minimo} e ${maximo}`);
  if (!/^\d+$/.test(valor.trim())) throw invalido;
  const numero = Number(valor);
  if (numero < minimo || numero > maximo) throw invalido;
  return numero;
}

export function lerArgumentos(argv: string[]): { execucao: Execucao; reindexar: boolean } {
  let umaVez = false;
  let intervalo: number | undefined;
  let reindexar = false;
  for (let i = 0; i < argv.length; i++) {
    const [nome, junto] = argv[i].split(/=(.*)/s, 2);
    if (nome === "--uma-vez" && junto === undefined) umaVez = true;
    else if (nome === "--reindexar" && junto === undefined) reindexar = true;
    else if (nome === "--intervalo") {
      if (intervalo !== undefined) throw new Error("--intervalo informado mais de uma vez");
      const valor = junto ?? argv[++i];
      if (valor === undefined) throw new Error(`--intervalo exige um valor inteiro entre 1 e ${INTERVALO_MAX_SEGUNDOS} segundos`);
      intervalo = inteiro(valor, "--intervalo", 0, 1, INTERVALO_MAX_SEGUNDOS);
    } else throw new Error(`Argumento desconhecido: ${nome}`);
  }
  if (umaVez === (intervalo !== undefined)) throw new Error("Informe exatamente um entre --uma-vez e --intervalo <segundos>");
  if (reindexar && intervalo !== undefined) throw new Error("--reindexar só combina com --uma-vez");
  return { execucao: umaVez ? { tipo: "uma-vez" } : { tipo: "intervalo", segundos: intervalo as number }, reindexar };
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

function urlDoMeili(env: NodeJS.ProcessEnv) {
  const bruto = texto(env, "MEILI_URL");
  let url: URL;
  try {
    url = new URL(bruto);
  } catch {
    throw new Error("MEILI_URL não é uma URL válida");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("MEILI_URL aceita só http ou https, sem usuário e senha");
  }
  return bruto;
}

/** Dois prefixos colidem se algum índice de um tem o mesmo nome que algum índice do outro. */
export function prefixosColidem(a: string, b: string) {
  const nomes = (prefixo: string) => INDICES.map((indice) => `${prefixo}${SUFIXOS[indice]}`);
  const doB = new Set(nomes(b));
  return nomes(a).some((nome) => doB.has(nome));
}

function prefixoDe(env: NodeJS.ProcessEnv, nome: string, padrao?: string) {
  const valor = env[nome]?.trim() || padrao;
  if (valor === undefined) return undefined;
  if (!PREFIXO.test(valor)) throw new Error(`${nome} aceita apenas letras, números, _ e -`);
  return valor;
}

/**
 * O banco usa o papel traco_indexador (enxerga todas as empresas e grava só os marcadores); a chave de escrita do Meilisearch
 * é exclusiva deste serviço. `INDEXADOR_PREFIXO` diferente de `MEILI_INDEX` liga a homologação: índices
 * separados e marcadores intactos. Nenhuma mensagem de erro inclui valor de segredo.
 */
export function lerConfig(
  argv: string[], env: NodeJS.ProcessEnv = process.env, arquivoChave = MEILI_INDEX_KEY_FILE,
): ConfigIndexador {
  const { execucao, reindexar } = lerArgumentos(argv);
  const ativo = prefixoDe(env, "MEILI_INDEX", "traco_itens") as string;
  const informado = prefixoDe(env, "INDEXADOR_PREFIXO");
  const homologacao = informado !== undefined && informado !== ativo;
  if (homologacao && prefixosColidem(informado, ativo)) throw new Error("INDEXADOR_PREFIXO colide com os índices ativos");
  if (homologacao && execucao.tipo !== "uma-vez") throw new Error("INDEXADOR_PREFIXO (homologação) só combina com --uma-vez");
  if (homologacao && reindexar) throw new Error("--reindexar não se aplica ao índice de homologação, que sempre é refeito");
  return {
    modo: homologacao ? "homologacao" : "ativo", reindexar, execucao,
    prefixo: homologacao ? informado : ativo,
    meiliUrl: urlDoMeili(env), meiliChave: chaveDeEscrita(env, arquivoChave),
    meiliTimeoutMs: inteiro(env.MEILI_TIMEOUT_MS, "MEILI_TIMEOUT_MS", 5000, 1, 30_000),
    database: {
      host: texto(env, "DB_HOST"), port: inteiro(env.DB_PORT, "DB_PORT", 5432, 1, 65_535), database: texto(env, "DB_NAME"),
      user: texto(env, "DB_USER"), password: texto(env, "DB_PASSWORD"), max: 2,
    },
  };
}
