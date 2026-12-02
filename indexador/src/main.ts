import { Pool } from "pg";
import { Executor } from "./application/executor";
import { Indexador } from "./application/indexador";
import { lerConfig, USO } from "./config";
import { IndexacaoPostgres } from "./infra/indexacao-postgres";
import { criarIndices } from "./infra/meili-indexacao";
import { TravaPostgres } from "./infra/trava-postgres";
import { criarSaida } from "./log";

const CONEXAO_TIMEOUT_MS = 5000;

async function main(): Promise<number> {
  const saida = criarSaida();
  const argv = process.argv.slice(2);
  if (argv.includes("--ajuda") || argv.includes("-h")) {
    process.stdout.write(`${USO}\n`);
    return 0;
  }
  let config;
  try {
    config = lerConfig(argv);
  } catch (erro) {
    saida.erro(erro instanceof Error ? erro.message : "Configuração inválida");
    process.stderr.write(`${USO}\n`);
    return 2;
  }
  const { max, ...banco } = config.database;
  const cliente = { ...banco, connectionTimeoutMillis: CONEXAO_TIMEOUT_MS };
  const pool = new Pool({ ...cliente, max });
  pool.on("error", () => saida.warn("Conexão ociosa do PostgreSQL perdida"));
  const indexador = new Indexador(
    new IndexacaoPostgres(pool),
    criarIndices({ url: config.meiliUrl, chave: config.meiliChave, timeoutMs: config.meiliTimeoutMs }, config.prefixo),
    { modo: config.modo, saida },
  );
  const executor = new Executor(indexador, new TravaPostgres(cliente), config, saida);

  let sinais = 0;
  const encerrar = (sinal: string) => {
    sinais += 1;
    if (sinais > 1) {
      saida.warn("Segundo sinal de encerramento: saindo sem esperar o lote");
      process.exit(1);
    }
    saida.log(`${sinal} recebido: terminando o lote em andamento`);
    executor.parar();
  };
  process.on("SIGTERM", () => encerrar("SIGTERM"));
  process.on("SIGINT", () => encerrar("SIGINT"));

  try {
    return await executor.executar();
  } catch (erro) {
    saida.erro(erro instanceof Error ? erro.message : "Falha no indexador");
    return 1;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

void main().then((codigo) => {
  process.exitCode = codigo;
});
