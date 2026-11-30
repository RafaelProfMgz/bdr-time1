import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createApi } from "../src/app";
import { inteiroJson } from "../src/modules/acervo/infra/inteiro-json";
import { readConfig } from "../src/infra/config/config";

type JsonPrimitive = string | number | boolean | null | undefined | IntegerLiteral;
type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

type Diferenca = {
  chave: string;
  esperado: JsonValue | undefined;
  atual: JsonValue | undefined;
};

type DivergenciaAberta = {
  chave: string;
  dono: string;
  ledger: string;
  motivo: string;
  esperadoHash: string;
  atualHash: string;
};

class IntegerLiteral {
  constructor(readonly texto: string) {}
}

class JsonLosslessParser {
  #posicao = 0;

  constructor(private readonly texto: string) {}

  parse(): JsonValue {
    const valor = this.valor();
    this.espacos();
    if (this.#posicao !== this.texto.length) throw new Error(`JSON inválido na posição ${this.#posicao}`);
    return valor;
  }

  private valor(): JsonValue {
    this.espacos();
    const inicio = this.texto[this.#posicao];
    if (inicio === "{") return this.objeto();
    if (inicio === "[") return this.lista();
    if (inicio === '"') return this.string();
    if (inicio === "t") return this.literal("true", true);
    if (inicio === "f") return this.literal("false", false);
    if (inicio === "n") return this.literal("null", null);
    return this.numero();
  }

  private objeto(): JsonObject {
    const valor: JsonObject = {};
    this.#posicao += 1;
    this.espacos();
    if (this.texto[this.#posicao] === "}") {
      this.#posicao += 1;
      return valor;
    }
    while (true) {
      const chave = this.string();
      this.espacos();
      this.exigir(":");
      valor[chave] = this.valor();
      this.espacos();
      if (this.texto[this.#posicao] === "}") {
        this.#posicao += 1;
        return valor;
      }
      this.exigir(",");
      this.espacos();
    }
  }

  private lista(): JsonValue[] {
    const valor: JsonValue[] = [];
    this.#posicao += 1;
    this.espacos();
    if (this.texto[this.#posicao] === "]") {
      this.#posicao += 1;
      return valor;
    }
    while (true) {
      valor.push(this.valor());
      this.espacos();
      if (this.texto[this.#posicao] === "]") {
        this.#posicao += 1;
        return valor;
      }
      this.exigir(",");
    }
  }

  private string(): string {
    const inicio = this.#posicao;
    if (this.texto[inicio] !== '"') throw new Error(`String esperada na posição ${inicio}`);
    this.#posicao += 1;
    let escape = false;
    while (this.#posicao < this.texto.length) {
      const atual = this.texto[this.#posicao++];
      if (escape) {
        escape = false;
      } else if (atual === "\\") {
        escape = true;
      } else if (atual === '"') {
        return JSON.parse(this.texto.slice(inicio, this.#posicao)) as string;
      }
    }
    throw new Error("String JSON sem fechamento");
  }

  private numero(): number | IntegerLiteral {
    const restante = this.texto.slice(this.#posicao);
    const achado = restante.match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
    if (!achado) throw new Error(`Valor JSON inválido na posição ${this.#posicao}`);
    this.#posicao += achado[0].length;
    if (!/[.eE]/.test(achado[0])) {
      const valor = inteiroJson(achado[0]);
      return Number.isSafeInteger(valor) ? valor : new IntegerLiteral(achado[0]);
    }
    return Number(achado[0]);
  }

  private literal(texto: string, valor: boolean | null): boolean | null {
    if (!this.texto.startsWith(texto, this.#posicao)) throw new Error(`Literal ${texto} esperado`);
    this.#posicao += texto.length;
    return valor;
  }

  private espacos() {
    while (/\s/.test(this.texto[this.#posicao] ?? "")) this.#posicao += 1;
  }

  private exigir(caractere: string) {
    if (this.texto[this.#posicao] !== caractere) throw new Error(`${caractere} esperado na posição ${this.#posicao}`);
    this.#posicao += 1;
  }
}

const METODOS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);
function divergencia(
  chave: string,
  dono: string,
  ledger: string,
  motivo: string,
  esperadoHash: string,
  atualHash: string,
): DivergenciaAberta {
  return { chave, dono, ledger, motivo, esperadoHash, atualHash };
}

const HASH_AUSENTE = "eb045d78d273107348b0300c01d29b7552d622abbc6faf81b3ec55359aa9950c";
const HASH_HEADER_CONTRATO = "6e1686e564e932154a537e88d743d2ca2ad926a7faf2bea675d775a6e5b9835e";
const HASH_HEADER_NEST = "f9a6cbdec08a85f916a8062b008bb963eee79a0ded089989808370bee850bb45";
const HASH_422_CONTRATO = "b76c3bd084a857a25c49de481023dc7806ace918cadde2889dec7c82bc2e6adb";
const HASH_422_DADOS = "7ba1665f2211cde80ea1cbd41ca7f1c601ad6f80ca66380ff41caf83689466f0";
const HASH_422_IDENTIDADE = "fce7b9e10eb583b288d2765d6506dbc0febbee9ebd815894e2cc5eb86d03e7e4";

const DIVERGENCIAS_ABERTAS: readonly DivergenciaAberta[] = [
  ...[
    ["GET /armazens", "traco-dados"],
    ["GET /armazens/{armazem_id}", "traco-dados"],
    ["GET /empresas/ativa", "traco-identidade"],
    ["GET /membros", "traco-identidade"],
    ["POST /membros", "traco-identidade"],
    ["GET /obras", "traco-dados"],
    ["GET /obras/{obra_id}", "traco-dados"],
    ["GET /obras/{obra_id}/historico", "traco-dados"],
    ["GET /obras/{obra_id}/orcamento", "traco-dados"],
    ["GET /obras/{obra_id}/propostas", "traco-dados"],
    ["GET /obras/{obra_id}/quantitativos", "traco-dados"],
    ["GET /orcamentos", "traco-dados"],
    ["GET /orcamentos/{orcamento_id}", "traco-dados"],
    ["GET /propostas", "traco-dados"],
    ["GET /referencias", "traco-dados"],
    ["GET /referencias/{obra_id}", "traco-dados"],
  ].map(([operacao, dono]) => divergencia(
    `${operacao} parâmetro header x-empresa-id schema`,
    dono,
    "L1-7",
    "anyOf [string uuid, null] com título e descrição no contrato; string uuid no NestJS",
    HASH_HEADER_CONTRATO,
    HASH_HEADER_NEST,
  )),
  ...[
    ["GET /armazens", "87d6fb86c4726040976c6401b84c6d0077aa8f0b399529006d1b14d085bd4e9d"],
    ["GET /armazens/{armazem_id}", "6185078f27146446a48709f76af353d7d62cba8f2343565e69f6d3bd24f41828"],
    ["GET /obras", "e18761544e883abb5068e7b9c70eaf11633db163b5f973fb33a2814a1c3336ab"],
    ["GET /obras/{obra_id}", "6041d31b0750b8abd7e53790a9b7e45740761672466958242297c285e0033fc7"],
    ["GET /obras/{obra_id}/historico", "81de8094c303880846e40a4573ef1fb159bbbcd45fbff0b3676f6add3a8b8f31"],
    ["GET /obras/{obra_id}/orcamento", "9c90204ef0016e19cc4e6ba05d534a5dc73356844218846f91bf9f054bb6d52d"],
    ["GET /obras/{obra_id}/propostas", "71dd1b1c7de7e43d81451be8d6a9c3959caa4c94e8306a8efb75299513648a9b"],
    ["GET /obras/{obra_id}/quantitativos", "58d9a6b2c8078141d2794b387aa44fb2ae1cac7b3304548d8ef192c303dfc23c"],
    ["GET /orcamentos", "54c02bc5a78ab1a221c622493165809a6dd3c0e3e863c92257c56e1125c76ce4"],
    ["GET /orcamentos/{orcamento_id}", "662b1d9c6ac4b91f1908948ad55fca79661ee92e1d216e2953cfd6898fd46c88"],
    ["GET /propostas", "6b7bf7424a3a037acc6b309840a00af1bf3dfa556a21e7148e66b3be822137b2"],
    ["GET /referencias", "0e12a6506ceb1c33a61a8f25b5ff6503c99bddb400273ae95bbc35fdcb0ae1c3"],
    ["GET /referencias/{obra_id}", "60d11a8f8f8c327ca53c1ab86b66bdb34c575c4062adcf273335d0af766bd5ce"],
  ].map(([operacao, esperadoHash]) => divergencia(
    `${operacao} status 200`,
    "traco-dados",
    "etapa 3.5",
    "schema de resposta ainda não modelado no NestJS",
    esperadoHash,
    HASH_AUSENTE,
  )),
  ...[
    ["GET /armazens", "traco-dados", HASH_422_DADOS],
    ["GET /armazens/{armazem_id}", "traco-dados", HASH_422_DADOS],
    ["POST /empresas", "traco-identidade", HASH_422_IDENTIDADE],
    ["GET /empresas/ativa", "traco-identidade", HASH_422_IDENTIDADE],
    ["GET /membros", "traco-identidade", HASH_422_IDENTIDADE],
    ["POST /membros", "traco-identidade", HASH_422_IDENTIDADE],
    ["GET /obras", "traco-dados", HASH_422_DADOS],
    ["GET /obras/{obra_id}", "traco-dados", HASH_422_DADOS],
    ["GET /obras/{obra_id}/historico", "traco-dados", HASH_422_DADOS],
    ["GET /obras/{obra_id}/orcamento", "traco-dados", HASH_422_DADOS],
    ["GET /obras/{obra_id}/propostas", "traco-dados", HASH_422_DADOS],
    ["GET /obras/{obra_id}/quantitativos", "traco-dados", HASH_422_DADOS],
    ["GET /orcamentos", "traco-dados", HASH_422_DADOS],
    ["GET /orcamentos/{orcamento_id}", "traco-dados", HASH_422_DADOS],
    ["GET /propostas", "traco-dados", HASH_422_DADOS],
    ["GET /referencias", "traco-dados", HASH_422_DADOS],
    ["GET /referencias/{obra_id}", "traco-dados", HASH_422_DADOS],
  ].map(([operacao, dono, atualHash]) => divergencia(
    `${operacao} status 422 schema`,
    dono,
    "etapa 3.5",
    "schema de resposta 422 ainda não modelado no NestJS",
    HASH_422_CONTRATO,
    atualHash,
  )),
  divergencia(
    "POST /empresas requestBody content application/json schema",
    "traco-identidade",
    "etapa 3.5",
    "schema do corpo de criação ainda não modelado integralmente no NestJS",
    "d19bbeb26ff06073fb99fe457e31fccd7a14ac25b63c97432e65a7165dd2cda5",
    "b9eb50c2135d3c544f69bfda4726ec87877efe7b6fab93b52f5020f1a90543d6",
  ),
  divergencia(
    "POST /membros requestBody content application/json schema",
    "traco-identidade",
    "etapa 3.5",
    "schema do corpo de criação ainda não modelado integralmente no NestJS",
    "c78425bcfe56f929a69f9c84e2e5ac4709d0f6b22755696f985606ee93084ef7",
    "d20115aeec4fc3f13efe722c0cfe4d86311060c3df2797b52aed2a53a8dddea0",
  ),
  ...[
    ["POST /empresas status 400"],
    ["POST /membros status 409"],
    ["GET /planos status 503"],
  ].map(([chave]) => divergencia(
    chave,
    "traco-identidade",
    "L1-7",
    "status de erro ainda não declarado no NestJS",
    HASH_AUSENTE,
    "244078ee4bec827f39edd485182f2796fc5370c344e0def759b392fb61891ad9",
  )),
];

const env = {
  APP_ENV: "local",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  DB_HOST: "127.0.0.1",
  DB_NAME: "traco",
  DB_APP_USER: "traco_app",
  DB_APP_PASSWORD: "local",
};

function objeto(valor: JsonValue | undefined): JsonObject {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor) && !(valor instanceof IntegerLiteral)
    ? valor as JsonObject
    : {};
}

function ponteiro(documento: JsonObject, ref: string): JsonValue {
  if (!ref.startsWith("#/")) throw new Error(`$ref externo não suportado: ${ref}`);
  return ref.slice(2).split("/").reduce<JsonValue>((atual, segmento) => {
    const proximo = objeto(atual)[segmento.replace(/~1/g, "/").replace(/~0/g, "~")];
    if (proximo === undefined) throw new Error(`$ref não encontrado: ${ref}`);
    return proximo;
  }, documento);
}

function resolver(documento: JsonObject, valor: JsonValue | undefined, vistos = new Set<string>()): JsonObject {
  const entrada = objeto(valor);
  const ref = entrada.$ref;
  if (typeof ref !== "string") return entrada;
  if (vistos.has(ref)) throw new Error(`$ref circular: ${ref}`);
  const resolvido = resolver(documento, ponteiro(documento, ref), new Set([...vistos, ref]));
  const sobrescrito = { ...entrada };
  delete sobrescrito.$ref;
  return { ...resolvido, ...sobrescrito };
}

function compararValor(valor: JsonValue | undefined): JsonValue | undefined {
  if (valor instanceof IntegerLiteral) return valor.texto;
  if (Array.isArray(valor)) return valor.map(compararValor).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (valor !== null && typeof valor === "object") {
    return Object.fromEntries(Object.entries(valor).sort(([a], [b]) => a.localeCompare(b)).map(([chave, item]) => [chave, compararValor(item)]));
  }
  return valor;
}

function assinatura(valor: JsonValue | undefined): string {
  return createHash("sha256").update(JSON.stringify(compararValor(valor)) ?? "undefined").digest("hex");
}

function schema(documento: JsonObject, valor: JsonValue | undefined, incluirMetadados = false): JsonObject {
  let entrada = resolver(documento, valor);
  const variantes = Array.isArray(entrada.anyOf) ? entrada.anyOf.map((item) => resolver(documento, item)) : [];
  const semNulo = variantes.filter((item) => item.type !== "null");
  const temNulo = variantes.length === 2 && semNulo.length === 1;
  if (temNulo) entrada = { ...entrada, ...semNulo[0], nullable: true };

  const tipoOriginal = Array.isArray(entrada.type) ? entrada.type.filter((item) => item !== "null") : entrada.type;
  const tipo = Array.isArray(tipoOriginal) && tipoOriginal.length === 1 ? tipoOriginal[0] : tipoOriginal;
  let minimum = entrada.minimum;
  let maximum = entrada.maximum;
  let exclusiveMinimum = entrada.exclusiveMinimum;
  let exclusiveMaximum = entrada.exclusiveMaximum;
  if (tipo === "integer" && typeof exclusiveMinimum === "number") {
    minimum = Math.floor(exclusiveMinimum) + 1;
    exclusiveMinimum = undefined;
  }
  if (tipo === "integer" && typeof exclusiveMaximum === "number") {
    maximum = Math.ceil(exclusiveMaximum) - 1;
    exclusiveMaximum = undefined;
  }

  const propriedades = Object.fromEntries(Object.entries(objeto(entrada.properties)).sort(([a], [b]) => a.localeCompare(b)).map(([nome, propriedade]) => [nome, schema(documento, propriedade)]));
  const adicional = entrada.additionalProperties;
  const normalizadoAdicional = typeof adicional === "boolean" ? adicional : adicional === undefined ? undefined : schema(documento, adicional);
  const combinacoes = (nome: "allOf" | "anyOf" | "oneOf") => Array.isArray(entrada[nome])
    ? entrada[nome].map((item) => schema(documento, item)).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
    : undefined;

  return {
    type: compararValor(tipo),
    nullable: entrada.nullable === true || (Array.isArray(entrada.type) && entrada.type.includes("null")),
    title: incluirMetadados ? compararValor(entrada.title) : undefined,
    description: incluirMetadados ? compararValor(entrada.description) : undefined,
    format: compararValor(entrada.format),
    minimum: compararValor(minimum),
    exclusiveMinimum: compararValor(exclusiveMinimum),
    maximum: compararValor(maximum),
    exclusiveMaximum: compararValor(exclusiveMaximum),
    multipleOf: compararValor(entrada.multipleOf),
    minLength: compararValor(entrada.minLength),
    maxLength: compararValor(entrada.maxLength),
    pattern: compararValor(entrada.pattern),
    minItems: compararValor(entrada.minItems),
    maxItems: compararValor(entrada.maxItems),
    uniqueItems: compararValor(entrada.uniqueItems),
    minProperties: compararValor(entrada.minProperties),
    maxProperties: compararValor(entrada.maxProperties),
    default: compararValor(entrada.default),
    enum: compararValor(entrada.enum),
    required: Array.isArray(entrada.required) ? [...entrada.required].sort() : undefined,
    properties: propriedades,
    items: entrada.items === undefined ? undefined : schema(documento, entrada.items),
    additionalProperties: normalizadoAdicional,
    allOf: combinacoes("allOf"),
    anyOf: temNulo ? undefined : combinacoes("anyOf"),
    oneOf: combinacoes("oneOf"),
  };
}

function conteudo(documento: JsonObject, valor: JsonValue | undefined): JsonObject {
  return Object.fromEntries(Object.entries(objeto(valor)).sort(([a], [b]) => a.localeCompare(b)).map(([tipo, media]) => {
    const normalizado = resolver(documento, media);
    return [tipo, { schema: schema(documento, normalizado.schema) }];
  }));
}

function operacao(documento: JsonObject, valor: JsonValue): JsonObject {
  const entrada = objeto(valor);
  const parametros = Object.fromEntries([
    ...(Array.isArray(entrada.parameters) ? entrada.parameters : []),
  ].map((item) => {
    const parametro = resolver(documento, item);
    const nome = `${parametro.in}:${parametro.name}`;
    return [nome, {
      name: parametro.name,
      in: parametro.in,
      required: parametro.required === true,
      schema: schema(documento, parametro.schema, parametro.in === "header" && parametro.name === "x-empresa-id"),
    }];
  }));

  const requestBody = entrada.requestBody === undefined ? undefined : resolver(documento, entrada.requestBody);
  const respostas = Object.fromEntries(Object.entries(objeto(entrada.responses)).sort(([a], [b]) => a.localeCompare(b)).map(([status, resposta]) => {
    const normalizada = resolver(documento, resposta);
    const headers = Object.fromEntries(Object.entries(objeto(normalizada.headers)).sort(([a], [b]) => a.localeCompare(b)).map(([nome, header]) => {
      const normalizado = resolver(documento, header);
      return [nome.toLowerCase(), { required: normalizado.required === true, schema: schema(documento, normalizado.schema, nome.toLowerCase() === "x-empresa-id") }];
    }));
    return [status, { headers, content: conteudo(documento, normalizada.content) }];
  }));

  return {
    operationId: entrada.operationId,
    tags: Array.isArray(entrada.tags) ? [...entrada.tags].sort() : [],
    permissao: entrada["x-permissao"],
    parameters: parametros,
    requestBody: requestBody === undefined ? undefined : { required: requestBody.required === true, content: conteudo(documento, requestBody.content) },
    responses: respostas,
  };
}

function diferencas(esperado: JsonObject, atual: JsonObject, prefixo = ""): Diferenca[] {
  const chaves = new Set([...Object.keys(esperado), ...Object.keys(atual)]);
  return [...chaves].flatMap((chave) => {
    const caminho = prefixo ? `${prefixo} ${chave}` : chave;
    const um = esperado[chave];
    const outro = atual[chave];
    if (caminho.endsWith(" schema")) {
      return JSON.stringify(compararValor(um)) === JSON.stringify(compararValor(outro)) ? [] : [{ chave: caminho, esperado: um, atual: outro }];
    }
    if (um !== null && outro !== null && typeof um === "object" && typeof outro === "object" && !Array.isArray(um) && !Array.isArray(outro)) {
      return diferencas(objeto(um), objeto(outro), caminho);
    }
    return JSON.stringify(compararValor(um)) === JSON.stringify(compararValor(outro)) ? [] : [{ chave: caminho, esperado: um, atual: outro }];
  });
}

function chaveDivergencia(metodo: string, caminho: string, diferenca: Diferenca): string {
  const rota = `${metodo.toUpperCase()} ${caminho}`;
  const status = diferenca.chave.match(/^responses (\S+)/)?.[1];
  if (status) return `${rota} status ${status}${diferenca.chave.includes(" schema") ? " schema" : ""}`;
  if (diferenca.chave.startsWith("parameters header:x-empresa-id schema")) {
    return `${rota} parâmetro header x-empresa-id schema`;
  }
  return `${rota} ${diferenca.chave}`;
}

test("OpenAPI NestJS mantém paridade semântica com o contrato", async (t) => {
  const app = await createApi(readConfig(env));
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");

  const resposta = await fetch(`${await app.getUrl()}/openapi.json`);
  assert.equal(resposta.status, 200);
  const atual = new JsonLosslessParser(await resposta.text()).parse();
  const esperado = new JsonLosslessParser(readFileSync("../docs/api/openapi.json", "utf8")).parse();
  const contrato = objeto(esperado);
  const nest = objeto(atual);
  const pendentes: string[] = [];
  const encontradas = new Set<string>();
  const inesperadas: string[] = [];

  for (const [caminho, itemContrato] of Object.entries(objeto(contrato.paths))) {
    const itemNest = objeto(objeto(nest.paths)[caminho]);
    for (const [metodo, operationContrato] of Object.entries(objeto(itemContrato))) {
      if (!METODOS.has(metodo)) continue;
      if (itemNest[metodo] === undefined) {
        pendentes.push(`${metodo.toUpperCase()} ${caminho}`);
        continue;
      }
      const esperadoNormalizado = operacao(contrato, operationContrato);
      const atualNormalizado = operacao(nest, itemNest[metodo]);
      for (const diferenca of diferencas(esperadoNormalizado, atualNormalizado)) {
        const chave = chaveDivergencia(metodo, caminho, diferenca);
        const divergencia = DIVERGENCIAS_ABERTAS.find((item) => item.chave === chave
          && item.esperadoHash === assinatura(diferenca.esperado)
          && item.atualHash === assinatura(diferenca.atual));
        if (divergencia) {
          encontradas.add(divergencia.chave);
        } else {
          inesperadas.push(`${chave}\n  contrato: ${JSON.stringify(diferenca.esperado)}\n  NestJS: ${JSON.stringify(diferenca.atual)}\n  hashes: ${assinatura(diferenca.esperado)} ${assinatura(diferenca.atual)}`);
        }
      }
    }
  }

  const corrigidas = DIVERGENCIAS_ABERTAS.filter((item) => !encontradas.has(item.chave));
  for (const rota of pendentes) console.info(`OpenAPI pendente no NestJS: ${rota}`);
  assert.deepEqual(inesperadas, [], `Divergências OpenAPI fora de DIVERGENCIAS_ABERTAS:\n${inesperadas.join("\n")}`);
  assert.deepEqual(corrigidas, [], `DIVERGENCIAS_ABERTAS corrigidas, remova a lista obsoleta:\n${corrigidas.map((item) => `${item.chave} (${item.dono}, ${item.ledger})`).join("\n")}`);
});
