import type { ReactNode } from "react";

/** Abertura da tela: o próximo passo como título, uma explicação curta e as ações. */
export function FraseGuia({
  titulo,
  texto,
  acoes,
  id = "titulo",
}: {
  titulo: ReactNode;
  texto?: ReactNode;
  acoes?: ReactNode;
  id?: string;
}) {
  return (
    <header>
      <h1 id={id} tabIndex={-1} className="max-w-[24ch] text-[clamp(1.5rem,2.7vw,2.125rem)] leading-[1.14] font-bold outline-none max-[759px]:max-w-none">
        {titulo}
      </h1>
      {texto ? <p className="mt-2 max-w-[60ch] text-base text-muted">{texto}</p> : null}
      {acoes ? <div className="mt-5 flex flex-wrap items-center gap-3">{acoes}</div> : null}
    </header>
  );
}
