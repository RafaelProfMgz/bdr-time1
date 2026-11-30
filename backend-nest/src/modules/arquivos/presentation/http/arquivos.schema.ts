import {
  erro, faltando, lerInteiro, lerLiteral, lerTexto,
  type Falha, type Loc, type RegrasTexto, type Resultado,
} from "../../../../infra/http/pydantic";
import { inteiroJson } from "../../../acervo/infra/inteiro-json";
import type { Leitura } from "../../application/arquivos.service";
import { ENTIDADES, TAMANHO_MAXIMO_ARQUIVO, type Entidade, type NovoArquivo } from "../../domain/arquivo";

const MODELO_ESPERADO: Falha = {
  type: "model_attributes_type",
  msg: "Input should be a valid dictionary or object to extract fields from",
};

const ID_MAXIMO = 2n ** 63n - 1n;
const ESPACO_RUST = "\\t-\\r \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const BORDAS_RUST = new RegExp(`^[${ESPACO_RUST}]+|[${ESPACO_RUST}]+$`, "gu");

type Leitor = (input: unknown) => Resultado<unknown>;
type Campo = { nome: string; ler: Leitor; obrigatorio?: boolean; anulavel?: boolean };

const registro = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);

/** `strip_whitespace` do Pydantic, que usa o `trim` do Rust. */
const texto = (regras: RegrasTexto, aparar = false): Leitor => (input) =>
  lerTexto(aparar && typeof input === "string" ? input.replace(BORDAS_RUST, "") : input, regras);

const SHA256 = /^[0-9a-f]{64}$/;

const CAMPOS: Campo[] = [
  { nome: "nome_arquivo", ler: texto({ minLength: 1, maxLength: 255 }, true), obrigatorio: true },
  { nome: "tamanho_bytes", ler: (input) => lerInteiro(input, { gt: 0, le: TAMANHO_MAXIMO_ARQUIVO }), obrigatorio: true },
  { nome: "sha256", ler: texto({ pattern: SHA256 }), obrigatorio: true },
  { nome: "content_type", ler: texto({ maxLength: 120 }), anulavel: true },
  { nome: "entidade", ler: (input) => lerLiteral(input, ENTIDADES), obrigatorio: true },
  { nome: "entidade_id", ler: texto({ minLength: 1, maxLength: 40 }), obrigatorio: true },
  { nome: "disciplina", ler: texto({ maxLength: 80 }, true), anulavel: true },
];

function lerModelo(input: unknown, loc: Loc, campos: Campo[], falhas: object[]) {
  if (!registro(input)) {
    falhas.push(erro(loc, input, MODELO_ESPERADO));
    return undefined;
  }
  const valores: Record<string, unknown> = {};
  for (const { nome, ler, obrigatorio, anulavel } of campos) {
    const caminho = [...loc, nome];
    if (!Object.hasOwn(input, nome)) {
      if (obrigatorio) falhas.push(faltando(caminho, input));
      else valores[nome] = null;
      continue;
    }
    const valor = input[nome];
    if (valor === null && anulavel) {
      valores[nome] = null;
      continue;
    }
    const lido = ler(valor);
    if (lido.ok) valores[nome] = lido.value;
    else falhas.push(erro(caminho, valor, lido));
  }
  return valores;
}

export function lerNovoArquivo(input: unknown): Leitura<NovoArquivo> {
  if (input === undefined) return { ok: false, detail: [faltando(["body"])] };
  const falhas: object[] = [];
  const valores = lerModelo(input, ["body"], CAMPOS, falhas);
  return falhas.length || !valores ? { ok: false, detail: falhas } : { ok: true, valor: valores as unknown as NovoArquivo };
}

export const escalar = (valor: unknown): string | undefined => {
  const ultimo = Array.isArray(valor) ? valor[valor.length - 1] : valor;
  return typeof ultimo === "string" ? ultimo : undefined;
};

/** `documento_id` do caminho (`gt=0`, `le=2**63-1`), como texto para o banco não perder precisão. */
export function lerDocumentoId(bruto: string): Leitura<string> {
  const loc = ["path", "documento_id"];
  const lido = lerInteiro(bruto);
  if (!lido.ok) return { ok: false, detail: [erro(loc, bruto, lido)] };
  const valor = BigInt(bruto.trim().replaceAll("_", "").replace(/\.0+$/, ""));
  if (valor <= 0n) {
    return { ok: false, detail: [erro(loc, bruto, { type: "greater_than", msg: "Input should be greater than 0", ctx: { gt: 0 } })] };
  }
  if (valor > ID_MAXIMO) {
    return {
      ok: false,
      detail: [erro(loc, bruto, {
        type: "less_than_equal", msg: `Input should be less than or equal to ${ID_MAXIMO}`,
        ctx: { le: inteiroJson(ID_MAXIMO.toString()) },
      })],
    };
  }
  return { ok: true, valor: valor.toString() };
}

export function lerConsulta(query: Record<string, unknown>): Leitura<{ entidade: Entidade; entidade_id: string }> {
  const falhas: object[] = [];
  const campos = { entidade: escalar(query.entidade), entidade_id: escalar(query.entidade_id) };
  const ler = (nome: keyof typeof campos, leitor: Leitor) => {
    const loc = ["query", nome];
    const bruto = campos[nome];
    if (bruto === undefined) {
      falhas.push(faltando(loc));
      return undefined;
    }
    const lido = leitor(bruto);
    if (lido.ok) return lido.value;
    falhas.push(erro(loc, bruto, lido));
    return undefined;
  };
  const entidade = ler("entidade", (input) => lerLiteral(input, ENTIDADES)) as Entidade | undefined;
  const entidade_id = ler("entidade_id", texto({ minLength: 1, maxLength: 40 })) as string | undefined;
  return falhas.length ? { ok: false, detail: falhas } : { ok: true, valor: { entidade: entidade!, entidade_id: entidade_id! } };
}
