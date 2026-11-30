import { logger } from "../infra/logging/log";
import { abrirAmbiente } from "./obra/ambiente";
import { USO_IMPORTAR, lerArgumentosImportar } from "./obra/argumentos";
import { executar } from "./obra/executar";
import { codigoDeSaida, importar, resumoImportacao } from "./obra/importar";

/**
 * Importa a pasta de uma obra para o banco: cada arquivo vira um `documento` (hash, revisão e disciplina do caminho) e as
 * planilhas viram `item_planilha` (aba e linha de origem) ou `planilha_linha`. Tudo nasce `pendente`. Reprocessar não duplica.
 * Sai com 1 se algum arquivo deu erro (inclusive `.xlsb`, sem leitor). Porte de `backend/app/importar_obra.py`.
 */
export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  await executar("ImportarObra", USO_IMPORTAR, async () => {
    const args = lerArgumentosImportar(argv);
    if (args === "ajuda") {
      console.log(USO_IMPORTAR);
      return;
    }
    const log = (mensagem: string) => logger.log(mensagem, "ImportarObra");
    if (args.dryRun) {
      const resumo = await importar(args, { log });
      console.log(resumoImportacao(resumo, true));
      return codigoDeSaida(resumo);
    }
    const ambiente = abrirAmbiente();
    try {
      const resumo = await importar(args, { transacoes: ambiente.transacoes, empresas: ambiente.empresas, log });
      console.log(resumoImportacao(resumo, false));
      return codigoDeSaida(resumo);
    } finally {
      await ambiente.encerrar();
    }
  });
}

if (require.main === module) void main();
