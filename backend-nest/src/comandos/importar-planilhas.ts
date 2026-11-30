// Importa as planilhas de gestão (controle de propostas, custos por centro de custo, quantitativos,
// históricos por obra e preços de referência) para o banco, no contexto de uma empresa (RLS).
//
//   node dist/src/comandos/importar-planilhas.js "/pasta/das/planilhas" --empresa-id <uuid> [--ensaio]
//
// Ambiente: DB_HOST, DB_PORT, DB_NAME, DB_APP_USER, DB_APP_PASSWORD (papel de runtime).
// Lê .xlsx e .xlsm pelo nome da aba; .xlsb é recusado com erro no resumo (converta para .xlsx).
// Arquivo acima de PLANILHAS_TAMANHO_MAX_MB (padrão 50) vira erro do arquivo, sem ser lido. Sai com 1 se algum arquivo deu erro.
// Todo registro guarda a origem (documento, aba, linha) e nasce `pendente`. Valor ausente ou
// inválido fica NULL. Rodar de novo não duplica: cada registro é único pela origem.
import { executar } from "./planilhas/importar";

void executar(process.argv.slice(2)).then((codigo) => {
  process.exitCode = codigo;
});
