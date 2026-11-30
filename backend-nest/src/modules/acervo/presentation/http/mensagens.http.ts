const plural = (n: number) => `${n} character${n === 1 ? "" : "s"}`;

export const textoValido = { message: "Input should be a valid string" };
export const comprimentoMinimo = (n: number) => ({ message: `String should have at least ${plural(n)}` });
export const comprimentoMaximo = (n: number) => ({ message: `String should have at most ${plural(n)}` });
export const padrao = (regex: RegExp) => ({ message: `String should match pattern '${regex.source}'` });

export function opcoes(valores: readonly string[]) {
  const aspas = valores.map((valor) => `'${valor}'`);
  const final = aspas.length > 1 ? ` or ${aspas.at(-1)}` : "";
  return { message: `Input should be ${aspas.slice(0, -1).join(", ")}${final}` };
}
