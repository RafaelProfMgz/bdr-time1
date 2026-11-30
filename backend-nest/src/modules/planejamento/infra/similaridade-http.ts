import { logger } from "../../../infra/logging/log";
import type { Ranking } from "../application/portas";
import {
  RankingIndisponivel, RankingNaoFinito, type AtributosRanking, type CandidatoRanking, type ResultadoRanking,
} from "../domain/planejamento";
import { prepararEntrada } from "./entrada-similaridade";

export interface ConfigSimilaridade {
  /** Base do serviço privado. Sem ela a similaridade responde indisponível. */
  url?: string;
  timeoutMs: number;
  maxCorpoBytes: number;
  maxRespostaBytes: number;
}

const MSG_NAO_FINITO = "Value error, entrada sem saída numérica válida";

type Registro = Record<string, unknown>;
const registro = (valor: unknown): valor is Registro => typeof valor === "object" && valor !== null && !Array.isArray(valor);

async function lerLimitado(resposta: Response, limite: number) {
  const declarado = Number(resposta.headers.get("content-length") ?? "0");
  if (declarado > limite) throw new RankingIndisponivel("resposta acima do limite");
  if (!resposta.body) return "";
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const parte of resposta.body as unknown as AsyncIterable<Uint8Array>) {
    total += parte.byteLength;
    if (total > limite) throw new RankingIndisponivel("resposta acima do limite");
    partes.push(parte);
  }
  return Buffer.concat(partes).toString("utf8");
}

function resultados(corpo: unknown): ResultadoRanking[] {
  const invalida = () => new RankingIndisponivel("resposta inválida do ranking");
  if (!registro(corpo) || typeof corpo.versao_algoritmo !== "string" || !Array.isArray(corpo.resultados)) throw invalida();
  return corpo.resultados.map((item: unknown) => {
    if (!registro(item) || typeof item.id !== "string" || !Number.isInteger(item.similaridade)
      || (item.similaridade as number) < 0 || (item.similaridade as number) > 100
      || !Array.isArray(item.comparados) || !Array.isArray(item.ausentes)
      || !item.ausentes.every((campo) => typeof campo === "string")) throw invalida();
    const comparados = item.comparados.map((c: unknown) => {
      if (!registro(c) || typeof c.campo !== "string" || typeof c.diferenca_pct !== "number" || !Number.isFinite(c.diferenca_pct)) {
        throw invalida();
      }
      return { campo: c.campo, diferenca_pct: c.diferenca_pct };
    });
    return { id: item.id, similaridade: item.similaridade as number, comparados, ausentes: item.ausentes as string[] };
  });
}

/** Problema só da lista (quantidade ou ids repetidos): não depende dos valores, então segue como indisponibilidade. */
const daLista = (item: Registro) => Array.isArray(item.loc) && item.loc.length === 2
  && item.loc[0] === "body" && item.loc[1] === "candidatos";

/**
 * 422 por valor: saída não finita ou entrada que o contrato recusa. O legado calcula com qualquer valor, então
 * essa recusa chega ao cliente como erro de validação do pedido, não como serviço fora do ar.
 */
function recusaPorValor(corpo: unknown) {
  if (!registro(corpo) || !Array.isArray(corpo.detail) || !corpo.detail.length) return false;
  return corpo.detail.every((item: unknown) => registro(item) && typeof item.type === "string" && !daLista(item))
    || corpo.detail.some((item: unknown) => registro(item) && item.type === "value_error"
      && Array.isArray(item.loc) && item.loc.length === 1 && item.loc[0] === "body"
      && typeof item.msg === "string" && item.msg.startsWith(MSG_NAO_FINITO));
}

/** Cliente do serviço privado `services/similaridade` (`POST /v1/ranquear`), com timeout e limite de corpo nos dois sentidos. */
export class SimilaridadeHttp implements Ranking {
  constructor(private readonly config: ConfigSimilaridade, private readonly buscar: typeof fetch = fetch) {}

  async ranquear(chaves: AtributosRanking, candidatos: CandidatoRanking[]): Promise<ResultadoRanking[]> {
    const { url, timeoutMs, maxCorpoBytes, maxRespostaBytes } = this.config;
    if (!url) return this.falhar("SIMILARIDADE_URL não configurada");
    const corpo = JSON.stringify(prepararEntrada(chaves, candidatos));
    if (Buffer.byteLength(corpo) > maxCorpoBytes) return this.falhar("corpo acima do limite do ranking");
    let status: number;
    let texto: string;
    try {
      const resposta = await this.buscar(new URL("v1/ranquear", url), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: corpo,
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      status = resposta.status;
      texto = await lerLimitado(resposta, maxRespostaBytes);
    } catch (erro) {
      const motivo = erro instanceof RankingIndisponivel ? erro.message
        : erro instanceof Error && ["TimeoutError", "AbortError"].includes(erro.name) ? "tempo esgotado" : "falha de comunicação";
      return this.falhar(motivo);
    }
    let json: unknown;
    try {
      json = JSON.parse(texto);
    } catch {
      return this.falhar(`resposta ${status} sem JSON`);
    }
    if (status === 200) {
      try {
        return resultados(json);
      } catch (erro) {
        return this.falhar((erro as Error).message);
      }
    }
    if (status === 422 && recusaPorValor(json)) throw new RankingNaoFinito();
    return this.falhar(`status ${status}`);
  }

  private falhar(motivo: string): never {
    logger.warn({ message: "Ranking de semelhança indisponível", motivo }, "SimilaridadeHttp");
    throw new RankingIndisponivel(motivo);
  }
}
