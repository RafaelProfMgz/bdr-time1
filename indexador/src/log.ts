import type { Saida } from "./application/indexador";

export type SaidaComErro = Saida & { erro(mensagem: string): void };

/** Uma linha JSON por evento; aviso e erro vão para stderr. Nunca recebe segredo. */
export function criarSaida(
  escrever: (fluxo: "out" | "err", linha: string) => void = (fluxo, linha) => {
    (fluxo === "out" ? process.stdout : process.stderr).write(`${linha}\n`);
  },
): SaidaComErro {
  const registrar = (nivel: string, fluxo: "out" | "err") => (mensagem: string) =>
    escrever(fluxo, JSON.stringify({ nivel, em: new Date().toISOString(), servico: "indexador", mensagem }));
  return { log: registrar("info", "out"), warn: registrar("aviso", "err"), erro: registrar("erro", "err") };
}
