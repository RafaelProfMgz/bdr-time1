/** Erro de uso ou de ambiente que encerra o comando com mensagem para a pessoa (o `sys.exit(msg)` do legado). */
export class ErroDeUso extends Error {}

/** Falha do serviço de processamento: não vira resultado vazio, e o comando termina com código 2. */
export class ProcessamentoIndisponivel extends Error {}

/** Descrição do erro sem o conteúdo do arquivo (só a classe de falha). */
export function descreverErro(erro: unknown): string {
  if (!(erro instanceof Error)) return "erro desconhecido";
  const mensagem = erro.message.replace(/\s+/g, " ").slice(0, 160);
  return mensagem ? `${erro.constructor.name}: ${mensagem}` : erro.constructor.name;
}
