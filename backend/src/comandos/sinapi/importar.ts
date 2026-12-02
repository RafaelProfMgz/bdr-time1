import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, extname } from "node:path";
import { parseArgs } from "node:util";
import { Client } from "pg";
import { ErroDoBanco, semValores } from "../erro-banco";
import { ErroDeUso, LayoutInesperado } from "./erros";
import { gravar, type Cliente, type ResumoGravacao } from "./gravacao";
import { ABA_ANALITICO, ABAS, interpretar, REGIMES, UFS, type Pedido, type PlanilhaSinapi, type Regime, type Uf } from "./layout";
import { lerAbasSinapi } from "./leitura";

export interface ConfigBanco {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface Argumentos extends Pedido {
  arquivo: string;
  ensaio: boolean;
}

const USO = "uso: importar-sinapi <SINAPI_Referência_AAAA_MM.xlsx> --uf UF --mes AAAA-MM --regime desonerado|nao_desonerado [--ensaio]";
const PERMISSAO_NEGADA = "42501";

/** Papel dono do banco: o papel de runtime só lê as tabelas SINAPI. */
export function lerConfigBanco(env: NodeJS.ProcessEnv = process.env): ConfigBanco {
  const obrigatorio = (nome: string) => {
    const valor = env[nome]?.trim();
    if (!valor) throw new ErroDeUso(`${nome} é obrigatório`);
    return valor;
  };
  const porta = Number(env.DB_PORT ?? "5432");
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new ErroDeUso("DB_PORT deve ser uma porta válida");
  return {
    host: obrigatorio("DB_HOST"),
    port: porta,
    database: obrigatorio("DB_NAME"),
    user: obrigatorio("DB_USER"),
    password: obrigatorio("DB_PASSWORD"),
  };
}

export function lerArgumentos(argv: string[]): Argumentos {
  let lido;
  try {
    lido = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        uf: { type: "string" }, mes: { type: "string" }, regime: { type: "string" }, ensaio: { type: "boolean", default: false },
      },
    });
  } catch (erro) {
    throw new ErroDeUso(`${USO}\n${erro instanceof Error ? erro.message : ""}`, 2);
  }
  const { uf, mes, regime } = lido.values;
  if (lido.positionals.length !== 1 || !uf || !mes || !regime) {
    throw new ErroDeUso(`${USO}\nargumentos obrigatórios: arquivo, --uf, --mes, --regime`, 2);
  }
  const sigla = uf.trim().toUpperCase();
  if (!(UFS as readonly string[]).includes(sigla)) throw new ErroDeUso(`--uf inválida: ${uf}`, 2);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new ErroDeUso(`--mes deve ser AAAA-MM: ${mes}`, 2);
  if (!(REGIMES as readonly string[]).includes(regime)) throw new ErroDeUso(`--regime deve ser ${REGIMES.join(" ou ")}`, 2);
  return { arquivo: lido.positionals[0] as string, uf: sigla as Uf, mes, regime: regime as Regime, ensaio: lido.values.ensaio === true };
}

async function sha256(caminho: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const parte of createReadStream(caminho)) hash.update(parte as Buffer);
  return hash.digest("hex");
}

export async function lerPlanilha(caminho: string, pedido: Pedido): Promise<PlanilhaSinapi> {
  if (extname(caminho).toLowerCase() !== ".xlsx") throw new ErroDeUso("A planilha oficial do SINAPI deve ser .xlsx");
  const { insumos, composicoes } = ABAS[pedido.regime];
  return interpretar(await lerAbasSinapi(caminho, [insumos, composicoes, ABA_ANALITICO]), pedido);
}

/** Lê, confere e grava numa transação só: ou a referência inteira entra (substituindo a anterior), ou nada muda. */
export async function importar(caminho: string, pedido: Pedido, config: ConfigBanco): Promise<ResumoGravacao> {
  const planilha = await lerPlanilha(caminho, pedido);
  const origem = { arquivo: basename(caminho).slice(0, 255), sha256: await sha256(caminho) };
  const cliente = new Client(config);
  cliente.on("error", () => undefined);
  await cliente.connect();
  try {
    await cliente.query("BEGIN");
    const resumo = await gravar(cliente as unknown as Cliente, planilha, origem);
    await cliente.query("COMMIT");
    return resumo;
  } catch (erro) {
    await cliente.query("ROLLBACK").catch(() => undefined);
    throw erro;
  } finally {
    await cliente.end();
  }
}

export function formatarResumo(pedido: Pedido, r: ResumoGravacao | PlanilhaSinapi, ensaio: boolean): string[] {
  const contagem = "substituiu" in r
    ? { insumos: r.insumos, composicoes: r.composicoes, itens: r.itens }
    : { insumos: r.insumos.length, composicoes: r.composicoes.length, itens: r.itens.length };
  const acao = ensaio ? "ENSAIO (nada gravado)" : "substituiu" in r && r.substituiu ? "referência substituída" : "referência nova";
  return [
    `SINAPI ${pedido.uf} ${pedido.mes} ${pedido.regime}: ${acao}`,
    `  insumos: ${contagem.insumos} | composições: ${contagem.composicoes} | itens de composição: ${contagem.itens}`,
  ];
}

/** Entrada do comando `importar-sinapi`. Devolve o código de saída. */
export async function executar(argv: string[], env: NodeJS.ProcessEnv = process.env): Promise<number> {
  try {
    const args = lerArgumentos(argv);
    const info = await stat(args.arquivo).catch(() => null);
    if (!info?.isFile()) throw new ErroDeUso(`Arquivo não encontrado: ${args.arquivo}`);
    const resultado = args.ensaio ? await lerPlanilha(args.arquivo, args) : await importar(args.arquivo, args, lerConfigBanco(env));
    for (const linha of formatarResumo(args, resultado, args.ensaio)) process.stdout.write(`${linha}\n`);
    return 0;
  } catch (erro) {
    if (erro instanceof ErroDeUso) {
      process.stderr.write(`${erro.message}\n`);
      return erro.codigoSaida;
    }
    if (erro instanceof LayoutInesperado) {
      process.stderr.write(`Layout inesperado, nada gravado: ${erro.message}\n`);
      return 1;
    }
    const seguro = semValores(erro);
    if (seguro instanceof ErroDoBanco) {
      const dica = seguro.codigo === PERMISSAO_NEGADA ? " (use o papel dono em DB_USER: o papel de runtime só lê o SINAPI)" : "";
      process.stderr.write(`Falha na importação, nada gravado: ${seguro.message}${dica}\n`);
      return 1;
    }
    const codigo = (erro as { code?: unknown })?.code;
    process.stderr.write(
      `Falha na importação, nada gravado: ${erro instanceof Error ? erro.name : "erro desconhecido"}${typeof codigo === "string" ? ` (${codigo})` : ""}\n`,
    );
    return 1;
  }
}
