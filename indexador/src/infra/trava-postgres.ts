import { Client, type ClientConfig } from "pg";
import type { Trava } from "../application/executor";

/** Chave própria da instância do indexador (a fila de itens usa outra, em `indexacao-postgres`). */
export const CHAVE_TRAVA_INSTANCIA = 761131915;

export interface ClienteTrava {
  connect(): Promise<unknown>;
  query(sql: string, valores?: unknown[]): Promise<{ rows: unknown[] }>;
  end(): Promise<void>;
  on(evento: "error", ouvinte: () => void): unknown;
}

/**
 * `pg_try_advisory_lock` de sessão numa conexão dedicada, fora do pool. A trava vale enquanto a conexão
 * viver: se ela cair o Postgres a libera e `perdida()` passa a devolver true.
 */
export class TravaPostgres implements Trava {
  private cliente?: ClienteTrava;
  private caiu = false;

  constructor(
    private readonly config: ClientConfig,
    private readonly criar: (config: ClientConfig) => ClienteTrava = (c) => new Client(c),
    private readonly chave: number = CHAVE_TRAVA_INSTANCIA,
  ) {}

  async tentar(): Promise<boolean> {
    if (this.cliente) throw new Error("A trava já está em uso por este processo");
    const cliente = this.criar(this.config);
    cliente.on("error", () => {
      this.caiu = true;
    });
    this.caiu = false;
    try {
      await cliente.connect();
      const linha = (await cliente.query("SELECT pg_try_advisory_lock($1) AS obtida", [this.chave])).rows[0] as { obtida: boolean };
      if (!linha.obtida) {
        await cliente.end().catch(() => undefined);
        return false;
      }
    } catch (erro) {
      await cliente.end().catch(() => undefined);
      throw erro;
    }
    this.cliente = cliente;
    return true;
  }

  async liberar(): Promise<void> {
    const cliente = this.cliente;
    this.cliente = undefined;
    if (!cliente) return;
    try {
      await cliente.query("SELECT pg_advisory_unlock($1)", [this.chave]);
    } catch {
      // Fechar a conexão libera a trava de qualquer forma.
    }
    await cliente.end().catch(() => undefined);
  }

  perdida(): boolean {
    return this.caiu;
  }
}
