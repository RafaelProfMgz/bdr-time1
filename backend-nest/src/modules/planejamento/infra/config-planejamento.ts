export interface ConfigSimilaridade {
  /** Base do serviço privado. Sem ela a similaridade responde indisponível. */
  url?: string;
  timeoutMs: number;
  maxCorpoBytes: number;
  maxRespostaBytes: number;
}

export interface ConfigBedrock {
  modelo: string;
  regiao: string;
  chaveId: string;
  segredo: string;
  token: string;
}

export interface ConfigPlanejamento {
  similaridade: ConfigSimilaridade;
  bedrock: ConfigBedrock;
}

export const CONFIG_PLANEJAMENTO = Symbol("CONFIG_PLANEJAMENTO");

function inteiro(env: NodeJS.ProcessEnv, nome: string, padrao: number, maximo: number) {
  const bruto = env[nome] ?? String(padrao);
  const valor = Number(bruto);
  if (!/^\d+$/.test(bruto) || valor < 1 || valor > maximo) throw new Error(`${nome} deve ser um inteiro entre 1 e ${maximo}`);
  return valor;
}

function urlInterna(valor: string | undefined) {
  if (!valor?.trim()) return undefined;
  let url: URL;
  try {
    url = new URL(valor.trim());
  } catch {
    throw new Error("SIMILARIDADE_URL exige uma URL HTTP ou HTTPS");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("SIMILARIDADE_URL exige uma URL HTTP ou HTTPS sem credenciais, consulta ou fragmento");
  }
  return url.href.endsWith("/") ? url.href : `${url.href}/`;
}

const texto = (env: NodeJS.ProcessEnv, nome: string, padrao = "") => env[nome]?.trim() || padrao;

/** Configuração do Planejar. Os nomes do Bedrock são os do backend legado. */
export function lerConfigPlanejamento(env: NodeJS.ProcessEnv = process.env): ConfigPlanejamento {
  return {
    similaridade: {
      url: urlInterna(env.SIMILARIDADE_URL),
      timeoutMs: inteiro(env, "SIMILARIDADE_TIMEOUT_MS", 5000, 60000),
      maxCorpoBytes: inteiro(env, "SIMILARIDADE_MAX_CORPO_BYTES", 1_048_576, 16_777_216),
      maxRespostaBytes: inteiro(env, "SIMILARIDADE_MAX_RESPOSTA_BYTES", 262_144, 16_777_216),
    },
    bedrock: {
      modelo: texto(env, "BEDROCK_MODELO", "us.amazon.nova-2-lite-v1:0"),
      regiao: texto(env, "BEDROCK_REGION", "us-east-1"),
      chaveId: texto(env, "BEDROCK_AWS_ACCESS_KEY_ID"),
      segredo: texto(env, "BEDROCK_AWS_SECRET_ACCESS_KEY"),
      token: texto(env, "AWS_BEDROCK_KEY"),
    },
  };
}
