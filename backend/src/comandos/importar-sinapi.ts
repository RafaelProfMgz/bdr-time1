// Importa uma referência do SINAPI (Caixa) para o banco: insumos, composições e itens das composições de uma UF,
// num mês e regime, lidos da planilha oficial "SINAPI_Referência_AAAA_MM.xlsx" (todas as UFs num arquivo).
//
//   node dist/src/comandos/importar-sinapi.js <arquivo.xlsx> --uf MT --mes 2026-08 --regime desonerado [--ensaio]
//
// Ambiente: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD (papel dono; o papel de runtime só lê o SINAPI).
// Grava numa transação; reimportar a mesma UF, mês e regime substitui a referência anterior inteira.
// Layout fora do esperado aborta sem gravar. Preço ou coeficiente vazio fica NULL. --ensaio só lê e confere.
import { executar } from "./sinapi/importar";

void executar(process.argv.slice(2)).then((codigo) => {
  process.exitCode = codigo;
});
