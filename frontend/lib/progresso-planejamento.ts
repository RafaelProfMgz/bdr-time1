export const ORDEM_ETAPAS = [
  "lendo-pedido",
  "buscando-acervo",
  "comparando",
  "carregando-materiais",
] as const;

export type NomeEtapaPlanejamento = (typeof ORDEM_ETAPAS)[number];

export const ROTULOS_ETAPAS: Record<NomeEtapaPlanejamento, string> = {
  "lendo-pedido": "Lendo o pedido",
  "buscando-acervo": "Buscando no acervo",
  comparando: "Comparando obras",
  "carregando-materiais": "Carregando materiais",
};

export type ProgressoPlanejamento =
  | { etapa: "lendo-pedido" }
  | { etapa: "buscando-acervo"; obras: number | null }
  | { etapa: "comparando"; obras: number }
  | { etapa: "carregando-materiais"; concluidas: number; total: number };

export type OperacoesPlanejamento<TPedido, TObra, TDetalhe> = {
  lerPedido: () => TPedido | Promise<TPedido>;
  buscarAcervo: (pedido: TPedido) => Promise<readonly TObra[]>;
  comparar: (
    pedido: TPedido,
    obras: readonly TObra[],
  ) => readonly TObra[] | Promise<readonly TObra[]>;
  carregarMaterial: (obra: TObra, indice: number) => Promise<TDetalhe>;
  limiteDetalhes?: number;
};

export type ResultadoDoFluxo<TPedido, TObra, TDetalhe> = {
  pedido: TPedido;
  obras: TObra[];
  detalhes: TDetalhe[];
};

export function podeIniciarExecucao(ocupado: boolean): boolean {
  return !ocupado;
}

export function estadoAposCancelamento(textoDoPedido: string): {
  tipo: "vazio";
  textoDoPedido: string;
} {
  return { tipo: "vazio", textoDoPedido };
}

export function ehErroDeCancelamento(causa: unknown, signalAbortado = false): boolean {
  if (signalAbortado) return true;
  return typeof causa === "object"
    && causa !== null
    && "name" in causa
    && causa.name === "AbortError";
}

export async function mapearComProgresso<T, U>(
  itens: readonly T[],
  carregar: (item: T, indice: number) => Promise<U>,
  aoConcluir: (concluidas: number, total: number) => void,
): Promise<U[]> {
  const total = itens.length;
  let concluidas = 0;
  aoConcluir(0, total);

  return Promise.all(
    itens.map(async (item, indice) => {
      const resultado = await carregar(item, indice);
      concluidas += 1;
      aoConcluir(concluidas, total);
      return resultado;
    }),
  );
}

export async function executarPlanejamentoComProgresso<TPedido, TObra, TDetalhe>(
  operacoes: OperacoesPlanejamento<TPedido, TObra, TDetalhe>,
  aoProgredir: (progresso: ProgressoPlanejamento) => void = () => undefined,
): Promise<ResultadoDoFluxo<TPedido, TObra, TDetalhe>> {
  aoProgredir({ etapa: "lendo-pedido" });
  const pedido = await operacoes.lerPedido();

  aoProgredir({ etapa: "buscando-acervo", obras: null });
  const encontradas = await operacoes.buscarAcervo(pedido);
  aoProgredir({ etapa: "buscando-acervo", obras: encontradas.length });

  aoProgredir({ etapa: "comparando", obras: encontradas.length });
  const comparadas = [...await operacoes.comparar(pedido, encontradas)];
  const limite = Math.max(
    0,
    Math.floor(operacoes.limiteDetalhes ?? comparadas.length),
  );
  const obras = comparadas.slice(0, limite);

  const detalhes = await mapearComProgresso(
    obras,
    operacoes.carregarMaterial,
    (concluidas, total) => {
      aoProgredir({ etapa: "carregando-materiais", concluidas, total });
    },
  );

  return { pedido, obras: comparadas, detalhes };
}
