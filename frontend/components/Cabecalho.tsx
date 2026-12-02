import type { ReactNode } from "react";

/**
 * Cabeçalho de página da área logada (DESIGN.md seção 4): título em Archivo expandida, frase de
 * contexto, ações à direita e a linha de cota que se desenha uma vez ao abrir (5.1).
 */
export function Cabecalho({
  titulo,
  descricao,
  acoes,
  antes,
  children,
}: {
  titulo: ReactNode;
  descricao?: ReactNode;
  acoes?: ReactNode;
  /** Linha pequena acima do título (ex.: "Boa tarde, Ana"), em texto normal, nunca caixa alta. */
  antes?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="cabecalho-pagina">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 max-w-3xl">
          {antes ? <p className="mb-2 text-muted">{antes}</p> : null}
          <h1>{titulo}</h1>
          {descricao ? <p className="mt-3 max-w-prose text-base text-muted">{descricao}</p> : null}
        </div>
        {acoes ? <div className="flex flex-wrap items-center gap-2">{acoes}</div> : null}
      </div>
      <span className="cota-titulo" aria-hidden="true" />
      {children}
    </header>
  );
}
