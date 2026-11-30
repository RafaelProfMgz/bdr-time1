const rawJSON = (JSON as unknown as { rawJSON(texto: string): unknown }).rawJSON;

export function inteiroJson(texto: string): number {
  if (!/^-?\d+$/.test(texto)) throw new Error(`Inteiro inválido vindo do PostgreSQL: ${texto}`);
  const valor = Number(texto);
  return (Number.isSafeInteger(valor) ? valor : rawJSON(texto)) as number;
}

export function inteiroJsonLiteral(texto: string): number {
  if (!/^-?\d+$/.test(texto)) throw new Error(`Inteiro inválido: ${texto}`);
  return { toJSON: () => rawJSON(texto) } as unknown as number;
}

export function comIdInteiro<T extends { id: string }>({ id, ...resto }: T): Omit<T, "id"> & { id: number } {
  return { id: inteiroJson(id), ...resto };
}
