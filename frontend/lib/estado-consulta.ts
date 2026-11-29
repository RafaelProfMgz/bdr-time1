export type IdentidadeConsulta = Readonly<{
  chave: string;
  versao: number;
}>;

export function respostaPertenceAConsultaAtual(
  resposta: IdentidadeConsulta,
  atual: IdentidadeConsulta,
): boolean {
  return resposta.chave === atual.chave && resposta.versao === atual.versao;
}
