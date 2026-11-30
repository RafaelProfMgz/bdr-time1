import type { ConfigProcessamento } from "../application/portas";

export const CONFIG_PROCESSAMENTO = Symbol("CONFIG_PROCESSAMENTO");

const TIMEOUT_TEXTO_MS = 30_000;
const TIMEOUT_TRANSCRICAO_MS = 300_000;

function urlPrivada(valor: string | undefined) {
  if (!valor?.trim()) return undefined;
  let url: URL;
  try {
    url = new URL(valor.trim());
  } catch {
    throw new Error("PROCESSAMENTO_URL exige uma URL HTTP ou HTTPS");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("PROCESSAMENTO_URL exige uma URL HTTP ou HTTPS sem credenciais, consulta ou fragmento");
  }
  return url.href.endsWith("/") ? url.href : `${url.href}/`;
}

function milissegundos(env: NodeJS.ProcessEnv, nome: string, padrao: number) {
  const bruto = env[nome] ?? String(padrao);
  const valor = Number(bruto);
  if (!/^\d+$/.test(bruto) || valor < 1 || valor > 1_800_000) {
    throw new Error(`${nome} deve ser um inteiro entre 1 e 1800000`);
  }
  return valor;
}

/**
 * Lê `PROCESSAMENTO_URL` e os prazos. Sem URL o módulo sobe e as rotas respondem 503: a fundação
 * pode mover estas variáveis para `infra/config`.
 */
export function lerConfigProcessamento(env: NodeJS.ProcessEnv = process.env): ConfigProcessamento {
  return {
    url: urlPrivada(env.PROCESSAMENTO_URL),
    timeoutTextoMs: milissegundos(env, "PROCESSAMENTO_TIMEOUT_MS", TIMEOUT_TEXTO_MS),
    timeoutTranscricaoMs: milissegundos(env, "PROCESSAMENTO_TRANSCRICAO_TIMEOUT_MS", TIMEOUT_TRANSCRICAO_MS),
  };
}
