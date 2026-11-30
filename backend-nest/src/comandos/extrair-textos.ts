import { logger } from "../infra/logging/log";
import { abrirAmbiente } from "./obra/ambiente";
import { USO_EXTRAIR, lerArgumentosExtrair } from "./obra/argumentos";
import { ErroDeUso } from "./obra/erros";
import { executar } from "./obra/executar";
import { codigoDeSaida, extrair, resumoExtracao } from "./obra/extrair";

/**
 * Lê o conteúdo dos documentos já catalogados de uma obra e grava no banco, com a origem (documento, página, aba, linha, trecho).
 * Texto de PDF vem do serviço privado de processamento. Tudo nasce `pendente`. Rodar de novo pula o que já foi lido (`--refazer`
 * lê tudo outra vez sem duplicar). Sai com 1 se algum arquivo deu erro e com 2 se o serviço de processamento falhou. Porte de `backend/app/extrair_textos.py`.
 */
export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  await executar("ExtrairTextos", USO_EXTRAIR, async () => {
    const args = lerArgumentosExtrair(argv);
    if (args === "ajuda") {
      console.log(USO_EXTRAIR);
      return;
    }
    const ambiente = abrirAmbiente();
    try {
      if (!ambiente.empresas) {
        throw new ErroDeUso("A busca da empresa pelo nome exige DB_USER e DB_PASSWORD (papel dono do banco).");
      }
      const resumo = await extrair(args, {
        transacoes: ambiente.transacoes,
        empresas: ambiente.empresas,
        leitores: { processamento: ambiente.processamento },
        log: (mensagem) => logger.log(mensagem, "ExtrairTextos"),
      });
      console.log(resumoExtracao(resumo));
      return codigoDeSaida(resumo);
    } finally {
      await ambiente.encerrar();
    }
  });
}

if (require.main === module) void main();
