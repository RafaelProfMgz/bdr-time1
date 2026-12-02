// Cria as chaves restritas do Meilisearch local e grava cada uma no volume do seu consumidor:
// a API lê a de busca e o indexador lê a de escrita. Roda no serviço `meili-init` do Compose.
// A chave mestra vem de MEILI_MASTER_KEY ou do arquivo /run/meili-master/master.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const url = (process.env.MEILI_URL ?? "http://meilisearch:7700").replace(/\/+$/, "");
const indice = process.env.MEILI_INDEX ?? "traco_itens";
const mestra = (process.env.MEILI_MASTER_KEY || readFileSync("/run/meili-master/master", "utf8")).trim();

const ACOES_INDEXACAO = [
  "indexes.get",
  "indexes.create",
  "settings.get",
  "settings.update",
  "tasks.get",
  "documents.add",
  "documents.delete",
];

/** UUID v5 estável por nome, para recriar a mesma chave a cada execução. */
function uid(nome) {
  const hash = createHash("sha1").update(`traco/${indice}/${nome}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function chamar(metodo, caminho, corpo) {
  const resposta = await fetch(`${url}${caminho}`, {
    method: metodo,
    headers: { authorization: `Bearer ${mestra}`, "content-type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  if (resposta.status === 404) return undefined;
  if (!resposta.ok) throw new Error(`Meilisearch ${metodo} ${caminho}: HTTP ${resposta.status}`);
  return resposta.json();
}

/** Chave restrita aos índices do Traço (`<índice>*`). */
async function garantirChave(nome, acoes) {
  const id = uid(nome);
  const existente = await chamar("GET", `/keys/${id}`);
  if (existente) return existente.key;
  const criada = await chamar("POST", "/keys", { uid: id, actions: acoes, indexes: [`${indice}*`], expiresAt: null });
  return criada.key;
}

const busca = await garantirChave("busca", ["search"]);
const indexacao = await garantirChave("indexacao", ACOES_INDEXACAO);
writeFileSync("/run/meili-busca/meili_search_key", busca, { mode: 0o444 });
writeFileSync("/run/meili-indexacao/meili_index_key", indexacao, { mode: 0o444 });
console.log("Chaves do Meilisearch gravadas.");
