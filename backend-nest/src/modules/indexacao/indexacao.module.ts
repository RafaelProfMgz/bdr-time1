import { Module, type BeforeApplicationShutdown, type DynamicModule, type OnApplicationShutdown } from "@nestjs/common";
import { Pool } from "pg";
import type { Config } from "../../infra/config/config";
import { ConfigModule } from "../../infra/config/config.module";
import { logger } from "../../infra/logging/log";
import { Indexador } from "./application/indexador";
import { lerConfigIndexacao, type ConfigIndexacao } from "./indexacao.config";
import { IndexacaoPostgres } from "./infra/indexacao-postgres";
import { criarIndices } from "./infra/meili-indexacao";

const POOL = Symbol("INDEXACAO_POOL");
const CONFIG_INDEXACAO = Symbol("CONFIG_INDEXACAO");

class EncerraPool implements OnApplicationShutdown {
  constructor(private readonly pool: Pool) {}
  async onApplicationShutdown() {
    await this.pool.end();
  }
}

/** Executa o comando configurado e para ao receber o sinal de encerramento, depois do ciclo corrente. */
export class ExecutorIndexacao implements BeforeApplicationShutdown {
  private parado = false;
  private execucao?: Promise<void>;

  constructor(private readonly indexador: Indexador, private readonly config: ConfigIndexacao) {}

  executar(): Promise<void> {
    this.execucao = this.rodar();
    return this.execucao;
  }

  private async rodar() {
    const { modo, comando, prefixo } = this.config;
    logger.log(`Indexador NestJS: modo ${modo}, prefixo ${prefixo}, comando ${comando}`, "Indexacao");
    if (modo === "homologacao") {
      logger.log({ message: "Índice de homologação reconstruído", indexados: await this.indexador.homologar() }, "Indexacao");
    } else if (comando === "reindexar") {
      logger.log({ message: "Índices em dia", ...await this.indexador.reindexar() }, "Indexacao");
    } else {
      await this.indexador.executar(() => !this.parado);
    }
  }

  async beforeApplicationShutdown() {
    this.parado = true;
    await this.execucao?.catch(() => undefined);
  }
}

@Module({})
export class IndexacaoModule {
  static register(config: Config): DynamicModule {
    const configuracao = lerConfigIndexacao(config);
    return {
      module: IndexacaoModule,
      imports: [ConfigModule.register(config)],
      providers: [
        { provide: CONFIG_INDEXACAO, useValue: configuracao },
        {
          provide: POOL,
          useFactory: () => {
            const pool = new Pool({ ...configuracao.database, connectionTimeoutMillis: config.timeout });
            pool.on("error", () => logger.warn("Conexão ociosa do PostgreSQL perdida", "Indexacao"));
            return pool;
          },
        },
        { provide: EncerraPool, inject: [POOL], useFactory: (pool: Pool) => new EncerraPool(pool) },
        {
          provide: ExecutorIndexacao,
          inject: [POOL, CONFIG_INDEXACAO],
          useFactory: (pool: Pool, c: ConfigIndexacao) => new ExecutorIndexacao(
            new Indexador(
              new IndexacaoPostgres(pool),
              criarIndices({ url: c.meiliUrl, chave: c.meiliChave, timeoutMs: c.meiliTimeoutMs }, c.prefixo),
              {
                modo: c.modo,
                saida: { log: (m) => logger.log(m, "Indexacao"), warn: (m) => logger.warn(m, "Indexacao") },
              },
            ),
            c,
          ),
        },
      ],
    };
  }
}
