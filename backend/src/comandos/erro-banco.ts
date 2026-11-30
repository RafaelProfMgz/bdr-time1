/**
 * Erro do `pg` sem a mensagem do driver: ela traz o valor da célula (`invalid input syntax for type numeric: "..."`,
 * `Key (...)=(...)`). Só o código SQLSTATE, a tabela e a origem (arquivo, aba, linhas) saem em log e resumo.
 */
export class ErroDoBanco extends Error {
  constructor(
    readonly codigo: string,
    readonly tabela: string | null,
    readonly origem: string | null,
  ) {
    super(
      [`erro do banco (código ${codigo}`, tabela ? `tabela ${tabela}` : null, origem ? `origem ${origem}` : null]
        .filter(Boolean)
        .join(", ") + ")",
    );
    this.name = "ErroDoBanco";
  }

  /** O mesmo erro com o arquivo à frente da origem. */
  comArquivo(arquivo: string): ErroDoBanco {
    return new ErroDoBanco(this.codigo, this.tabela, [arquivo, this.origem].filter(Boolean).join(", "));
  }
}

interface ErroPg {
  code: string;
  severity: string;
  table?: string;
}

/** Erro devolvido pelo servidor Postgres (o `DatabaseError` do `pg` traz `severity` e um SQLSTATE de 5 caracteres). */
export function ehErroDoPg(erro: unknown): erro is Error & ErroPg {
  if (!(erro instanceof Error)) return false;
  const { code, severity } = erro as Partial<ErroPg>;
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) && typeof severity === "string";
}

/** Converte o erro do `pg` em `ErroDoBanco`; `tabela` e `origem` valem quando o driver não informa a tabela. Outros erros voltam como estão. */
export function semValores(erro: unknown, tabela: string | null = null, origem: string | null = null): unknown {
  if (erro instanceof ErroDoBanco) return erro;
  if (!ehErroDoPg(erro)) return erro;
  return new ErroDoBanco(erro.code, erro.table ?? tabela, origem);
}

/** Origem de um lote de linhas: `lote da aba X, linhas 10-20`. O banco recusa o lote inteiro, sem apontar a linha. */
export function origemDoLote(lote: readonly { aba: string; linha: number }[]): string | null {
  const primeira = lote[0];
  const ultima = lote[lote.length - 1];
  if (!primeira || !ultima) return null;
  if (primeira.aba !== ultima.aba) return `lote da aba ${primeira.aba} (linha ${primeira.linha}) até a aba ${ultima.aba} (linha ${ultima.linha})`;
  const linhas = lote.map((x) => x.linha);
  return `lote da aba ${primeira.aba}, linhas ${Math.min(...linhas)}-${Math.max(...linhas)}`;
}
