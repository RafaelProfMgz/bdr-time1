export type ItemBuscaComando = {
  tipo: "orcamento" | "obra";
  id: string;
  titulo: string;
  codigo?: string;
  href: string;
};

export type EventoAtalhoPaleta = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey?: boolean;
};

export function normalizarBuscaComando(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

export function filtrarItensComando<T extends ItemBuscaComando>(
  itens: readonly T[],
  termo: string,
): T[] {
  const termoNormalizado = normalizarBuscaComando(termo).trim();
  if (termoNormalizado.length === 0) return [...itens];

  return itens.filter((item) => {
    const campos = item.tipo === "orcamento"
      ? [item.titulo, item.codigo]
      : [item.titulo];

    return campos.some((campo) =>
      campo !== undefined
      && normalizarBuscaComando(campo).includes(termoNormalizado)
    );
  });
}

export function empresaParaConsulta(
  aberta: boolean,
  empresaId: string | undefined,
): string | undefined {
  return aberta ? empresaId : undefined;
}

export function ehAtalhoDaPaleta(evento: EventoAtalhoPaleta): boolean {
  return !evento.altKey
    && (evento.ctrlKey || evento.metaKey)
    && evento.key.toLocaleLowerCase("pt-BR") === "k";
}
