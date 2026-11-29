import { Fragment, type ReactNode } from "react";

/** Negrito (**x**) e itálico (_x_ ou *x*) dentro de uma linha. Sem HTML: só texto do React. */
function emLinha(texto: string): ReactNode[] {
  const partes = texto.split(/(\*\*[^*]+\*\*|_[^_]+_|\*[^*\s][^*]*\*)/g);
  return partes.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if ((p.startsWith("_") && p.endsWith("_")) || (p.startsWith("*") && p.endsWith("*") && p.length > 2))
      return <em key={i}>{p.slice(1, -1)}</em>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

/** Markdown simples que a IA escreve: títulos, listas, citação e parágrafos. */
export function TextoDaIa({ texto }: { texto: string }) {
  const blocos: ReactNode[] = [];
  let lista: { ordenada: boolean; itens: string[] } | null = null;
  const fecharLista = () => {
    if (!lista) return;
    const Tag = lista.ordenada ? "ol" : "ul";
    blocos.push(
      <Tag key={blocos.length} className={`${lista.ordenada ? "list-decimal" : "list-disc"} flex flex-col gap-1 pl-5`}>
        {lista.itens.map((item, i) => (
          <li key={i}>{emLinha(item)}</li>
        ))}
      </Tag>,
    );
    lista = null;
  };

  for (const bruta of texto.split("\n")) {
    const linha = bruta.trim();
    const item = linha.match(/^(?:[-*•]|(\d+)[.)])\s+(.*)$/);
    if (item) {
      const ordenada = item[1] !== undefined;
      if (lista && lista.ordenada !== ordenada) fecharLista();
      lista ??= { ordenada, itens: [] };
      lista.itens.push(item[2]);
      continue;
    }
    if (lista && linha && bruta.startsWith("  ")) {
      lista.itens[lista.itens.length - 1] += ` ${linha}`; // continuação do item
      continue;
    }
    fecharLista();
    if (!linha) continue;
    const titulo = linha.match(/^#{1,6}\s+(.*)$/);
    if (titulo) {
      blocos.push(
        <h3 key={blocos.length} className="mt-2 font-semibold">
          {emLinha(titulo[1])}
        </h3>,
      );
    } else if (linha.startsWith(">")) {
      blocos.push(
        <p key={blocos.length} className="border-l-2 border-border pl-3 text-muted">
          {emLinha(linha.replace(/^>\s*/, ""))}
        </p>,
      );
    } else {
      blocos.push(<p key={blocos.length}>{emLinha(linha)}</p>);
    }
  }
  fecharLista();
  return <div className="flex flex-col gap-2 text-sm leading-relaxed">{blocos}</div>;
}
