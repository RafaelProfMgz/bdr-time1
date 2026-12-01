"use client";

import Link from "next/link";
import { Cabecalho } from "@/components/historico/comum";
import { ImportarFornecedores } from "@/components/historico/ImportarFornecedores";
import { botao } from "@/components/ui";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";

export default function ImportarPlanilhaDeFornecedores() {
  const empresa = empresaAtiva(useSessao());
  return (
    <>
      <title>Importar fornecedores | TRAÇO</title>
      <Cabecalho
        titulo="Importar fornecedores"
        descricao="Envie uma planilha, confira como as colunas foram lidas, corrija o que for preciso e confirme. Nenhum fornecedor entra no cadastro antes da confirmação."
        acoes={<Link href="/fornecedores" className={botao.secundario}>Voltar para fornecedores</Link>}
      />
      {empresa ? <ImportarFornecedores key={empresa.id} empresa={empresa.id} /> : null}
    </>
  );
}
