export const ENTIDADES = ["obra", "fornecedor", "orcamento", "controle_proposta", "armazem_graneleiro"] as const;
export type Entidade = (typeof ENTIDADES)[number];

export const TAMANHO_MAXIMO_ARQUIVO = 500 * 1024 * 1024;
export const EXPIRA_LEITURA_SEGUNDOS = 300;
export const EXPIRA_ENVIO_SEGUNDOS = 900;

export type StatusDocumento = "na_fila" | "processando" | "concluido" | "erro" | "superado";

export interface NovoArquivo {
  nome_arquivo: string;
  tamanho_bytes: number;
  sha256: string;
  content_type: string | null;
  entidade: Entidade;
  entidade_id: string;
  disciplina: string | null;
}

/** Registro de `documento` como a API o expõe. Inteiros e instantes chegam do banco como texto. */
export interface DocumentoRegistro {
  id: string;
  nome_arquivo: string;
  extensao: string | null;
  tamanho_bytes: string | null;
  disciplina: string | null;
  status: string;
  criado_em: string;
  s3_key: string;
  content_type: string | null;
}

const ESPACO_PYTHON = "\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const BORDAS_PYTHON = new RegExp(`^[${ESPACO_PYTHON}]+|[${ESPACO_PYTHON}]+$`, "gu");
const INTEIRO_PYTHON = /^[+-]?\d+(?:_\d+)*$/;
const UUID_PYTHON = /^[0-9a-f]{32}$/i;
const LIMITE_INT64 = 2n ** 63n;

/** Nome do arquivo como `PurePosixPath(nome).name`: último componente, sem `.` nem barras repetidas. */
function ultimoComponente(caminho: string) {
  return caminho.split("/").filter((parte) => parte !== "" && parte !== ".").at(-1) ?? "";
}

const recortar = (texto: string, tamanho: number) => [...texto].slice(0, tamanho).join("");

export function nomeDoArquivo(enviado: string) {
  return recortar(ultimoComponente(enviado), 255) || "arquivo";
}

/** `PurePath(nome).suffix.lower().lstrip(".")[:10]`, ou `null` sem extensão. */
export function extensaoDoArquivo(nome: string) {
  const ponto = nome.lastIndexOf(".");
  const sufixo = ponto > 0 && ponto < nome.length - 1 ? nome.slice(ponto) : "";
  return recortar(sufixo.toLowerCase().replace(/^\.+/, ""), 10) || null;
}

export function chaveDoArquivo(empresaId: string, sha256: string, extensao: string | null) {
  return `empresas/${empresaId}/arquivos/${sha256}${extensao ? `.${extensao}` : ""}`;
}

/** Chave sem cópia no S3: documento catalogado pelo importador a partir de uma pasta. */
export const semCopiaNoS3 = (chave: string) => chave.startsWith("local/");

/**
 * Id da entidade como o legado o converte (`int(...)` ou `UUID(...)`), em texto canônico.
 * `undefined` quando não é um id válido: o chamador responde 404, como o legado.
 */
export function idDaEntidade(entidade: Entidade, bruto: string): string | undefined {
  if (entidade === "fornecedor" || entidade === "orcamento") {
    const hex = bruto.replaceAll("urn:", "").replaceAll("uuid:", "").replace(/^[{}]+|[{}]+$/g, "").replaceAll("-", "");
    if (!UUID_PYTHON.test(hex)) return undefined;
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`.toLowerCase();
  }
  const texto = bruto.replace(BORDAS_PYTHON, "");
  if (!INTEIRO_PYTHON.test(texto)) return undefined;
  const valor = BigInt(texto.replaceAll("_", ""));
  return valor > 0n && valor < LIMITE_INT64 ? valor.toString() : undefined;
}
