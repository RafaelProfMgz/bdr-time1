export interface CampoImportavel {
  campo: string;
  rotulo: string;
  obrigatorio: boolean;
  /** Cabeçalhos reconhecidos na sugestão automática, já normalizados (sem acento, minúsculos). */
  sinonimos: string[];
}

/** Campo -> índice da coluna (a partir de 0) ou `null` quando o campo não vem do arquivo. */
export type Mapeamento = Record<string, number | null>;

export function normalizarCabecalho(texto: string) {
  return texto.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\./g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** Sugere a coluna de cada campo pelo cabeçalho; cada coluna vai para um campo só. */
export function sugerirMapeamento(cabecalhos: (string | null)[], campos: CampoImportavel[]): Mapeamento {
  const normalizados = cabecalhos.map((cabecalho) => cabecalho ? normalizarCabecalho(cabecalho) : "");
  const usadas = new Set<number>();
  const mapeamento: Mapeamento = {};
  for (const campo of campos) {
    const nomes = [normalizarCabecalho(campo.rotulo), normalizarCabecalho(campo.campo), ...campo.sinonimos];
    const coluna = normalizados.findIndex((cabecalho, i) => !usadas.has(i) && cabecalho !== "" && nomes.includes(cabecalho));
    mapeamento[campo.campo] = coluna >= 0 ? coluna : null;
    if (coluna >= 0) usadas.add(coluna);
  }
  return mapeamento;
}

/** Erros do mapeamento enviado pelo usuário, com o caminho do campo. Vazio quando é válido. */
export function errosDoMapeamento(mapeamento: Mapeamento, campos: CampoImportavel[], colunas: number) {
  const erros: { campo: string; mensagem: string }[] = [];
  const conhecidos = new Set(campos.map(({ campo }) => campo));
  for (const campo of Object.keys(mapeamento)) {
    if (!conhecidos.has(campo)) erros.push({ campo, mensagem: `Campo desconhecido: ${campo}.` });
  }
  const donos = new Map<number, string>();
  for (const { campo, rotulo, obrigatorio } of campos) {
    const coluna = mapeamento[campo] ?? null;
    if (coluna === null) {
      if (obrigatorio) erros.push({ campo, mensagem: `Associe uma coluna a ${rotulo}.` });
      continue;
    }
    if (!Number.isInteger(coluna) || coluna < 0 || coluna >= colunas) {
      erros.push({ campo, mensagem: `A coluna escolhida para ${rotulo} não existe no arquivo.` });
    } else if (donos.has(coluna)) {
      erros.push({ campo, mensagem: `A mesma coluna foi associada a ${donos.get(coluna)} e a ${rotulo}.` });
    } else {
      donos.set(coluna, rotulo);
    }
  }
  return erros;
}

/** Mapeamento com todos os campos, na ordem da definição, para o hash do lote não depender da ordem das chaves. */
export const mapeamentoCompleto = (mapeamento: Mapeamento, campos: CampoImportavel[]): Mapeamento =>
  Object.fromEntries(campos.map(({ campo }) => [campo, mapeamento[campo] ?? null]));
