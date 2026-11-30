import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Pool, type PoolClient } from "pg";
import { CONFIG, type Config } from "../config/config";
import { logger } from "../logging/log";

@Injectable()
export class PostgresService implements OnApplicationShutdown {
  private readonly pool: Pool;

  constructor(@Inject(CONFIG) { database, timeout }: Config) {
    this.pool = new Pool({
      ...database,
      connectionTimeoutMillis: timeout,
      statement_timeout: timeout,
      query_timeout: timeout,
    });
    this.pool.on("error", () => logger.warn("Conexão ociosa do PostgreSQL perdida"));
  }

  async assertReady(connection: Pick<PoolClient, "query"> = this.pool) {
    const result = await connection.query<{ safe: boolean }>(`
      SELECT EXISTS (
        SELECT FROM pg_class
        WHERE oid = to_regclass('public.obra') AND relrowsecurity
      ) AND NOT EXISTS (
        SELECT FROM pg_roles
        WHERE (rolsuper OR rolbypassrls) AND pg_has_role(current_user, oid, 'MEMBER')
      ) AND NOT EXISTS (
        SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relrowsecurity
          AND pg_has_role(current_user, c.relowner, 'MEMBER')
      ) AS safe
    `);
    if (!result.rows[0]?.safe) throw new Error("Papel de runtime incompatível com RLS");
  }

  async transaction<T>(execute: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    let discard = false;
    try {
      await client.query("BEGIN");
      await this.assertReady(client);
      const result = await execute(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      client.release(discard);
    }
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
