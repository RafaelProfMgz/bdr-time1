import "reflect-metadata";
import assert from "node:assert/strict";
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
  corresponde: (chave: string) => boolean;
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
const DIVERGENCIAS_ABERTAS: readonly DivergenciaAberta[] = [
  {
    chave: "POST /empresas status 400",
    dono: "traco-identidade",
    ledger: "L1-7",
    corresponde: (chave) => chave === "POST /empresas status 400",
  },
  {
    chave: "POST /membros status 409",
    dono: "traco-identidade",
    ledger: "L1-7",
    corresponde: (chave) => chave === "POST /membros status 409",
  },
  {
    chave: "GET /planos status 503",
    dono: "traco-identidade",
    ledger: "L1-7",
    corresponde: (chave) => chave === "GET /planos status 503",
  },
  {
    chave: "schema do header x-empresa-id",
    dono: "traco-identidade",
    ledger: "L1-7",
    corresponde: (chave) => chave.endsWith("parâmetro header x-empresa-id schema"),
  },
  {
    chave: "minimum do identificador de rota do acervo",
    dono: "traco-dados",
    ledger: "R7",
    corresponde: (chave) => [
      "GET /armazens/{armazem_id} parameters path:armazem_id schema minimum",
      "GET /obras/{obra_id} parameters path:obra_id schema minimum",
      "GET /obras/{obra_id}/historico parameters path:obra_id schema minimum",
      "GET /obras/{obra_id}/orcamento parameters path:obra_id schema minimum",
      "GET /obras/{obra_id}/propostas parameters path:obra_id schema minimum",
      "GET /obras/{obra_id}/quantitativos parameters path:obra_id schema minimum",
      "GET /referencias/{obra_id} parameters path:obra_id schema minimum",
    ].includes(chave),
  },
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

function schema(documento: JsonObject, valor: JsonValue | undefined): JsonObject {
  let entrada = resolver(documento, valor);
  const anyOf = entrada.anyOf;
  const tipos = Array.isArray(anyOf) ? anyOf.map((item) => resolver(documento, item)) : [];
  const nulo = tipos.find((item) => item.type === "null");
  if (nulo) entrada = { ...tipos.find((item) => item.type !== "null"), nullable: true };
  const tipo = Array.isArray(entrada.type) ? entrada.type.filter((item) => item !== "null") : entrada.type;
  return {
    type: Array.isArray(tipo) && tipo.length === 1 ? tipo[0] : compararValor(tipo),
    nullable: entrada.nullable === true,
    minimum: compararValor(entrada.minimum),
    maximum: compararValor(entrada.maximum),
    minLength: compararValor(entrada.minLength),
    maxLength: compararValor(entrada.maxLength),
    minItems: compararValor(entrada.minItems),
    maxItems: compararValor(entrada.maxItems),
    default: compararValor(entrada.default),
    enum: compararValor(entrada.enum),
  };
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
      schema: schema(documento, parametro.schema),
    }];
  }));

  const respostas = Object.fromEntries(Object.entries(objeto(entrada.responses)).sort(([a], [b]) => a.localeCompare(b)).map(([status, resposta]) => {
    const headers = Object.fromEntries(Object.entries(objeto(resolver(documento, resposta).headers)).sort(([a], [b]) => a.localeCompare(b)).map(([nome, header]) => {
      const normalizado = resolver(documento, header);
      return [nome.toLowerCase(), { required: normalizado.required === true, schema: schema(documento, normalizado.schema) }];
    }));
    return [status, { headers }];
  }));

  return {
    operationId: entrada.operationId,
    tags: Array.isArray(entrada.tags) ? [...entrada.tags].sort() : [],
    permissao: entrada["x-permissao"],
    parameters: parametros,
    responses: respostas,
  };
}

function diferencas(esperado: JsonObject, atual: JsonObject, prefixo = ""): Diferenca[] {
  const chaves = new Set([...Object.keys(esperado), ...Object.keys(atual)]);
  return [...chaves].flatMap((chave) => {
    const caminho = prefixo ? `${prefixo} ${chave}` : chave;
    const um = esperado[chave];
    const outro = atual[chave];
    if (um !== null && outro !== null && typeof um === "object" && typeof outro === "object" && !Array.isArray(um) && !Array.isArray(outro)) {
      return diferencas(objeto(um), objeto(outro), caminho);
    }
    return JSON.stringify(compararValor(um)) === JSON.stringify(compararValor(outro)) ? [] : [{ chave: caminho, esperado: um, atual: outro }];
  });
}

function chaveDivergencia(metodo: string, caminho: string, diferenca: Diferenca): string {
  const rota = `${metodo.toUpperCase()} ${caminho}`;
  if (diferenca.chave === "responses 400") return `${rota} status 400`;
  if (diferenca.chave === "responses 409") return `${rota} status 409`;
  if (diferenca.chave === "responses 503") return `${rota} status 503`;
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
        const divergencia = DIVERGENCIAS_ABERTAS.find((item) => item.corresponde(chave));
        if (divergencia) {
          encontradas.add(divergencia.chave);
        } else {
          inesperadas.push(`${chave}\n  contrato: ${JSON.stringify(diferenca.esperado)}\n  NestJS: ${JSON.stringify(diferenca.atual)}`);
        }
      }
    }
  }

  const corrigidas = DIVERGENCIAS_ABERTAS.filter((item) => !encontradas.has(item.chave));
  for (const rota of pendentes) console.info(`OpenAPI pendente no NestJS: ${rota}`);
  assert.deepEqual(inesperadas, [], `Divergências OpenAPI fora de DIVERGENCIAS_ABERTAS:\n${inesperadas.join("\n")}`);
  assert.deepEqual(corrigidas, [], `DIVERGENCIAS_ABERTAS corrigidas, remova a lista obsoleta:\n${corrigidas.map((item) => `${item.chave} (${item.dono}, ${item.ledger})`).join("\n")}`);
});
