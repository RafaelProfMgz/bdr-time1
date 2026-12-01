"use client";

import Link from "next/link";
import { Cabecalho } from "@/components/historico/comum";
import { ImportarPrecos } from "@/components/historico/ImportarPrecos";
import { botao } from "@/components/ui";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";

export default function ImportarTabelaDePrecos() {
  const empresa = empresaAtiva(useSessao());
  return (
    <>
      <title>Importar tabela de preços | TRAÇO</title>
      <Cabecalho
        titulo="Importar tabela de preços"
        descricao="Escolha o tipo, envie a planilha, confira como cada valor foi lido, corrija o que for preciso e confirme. Nenhum preço entra na tabela antes da confirmação."
        acoes={<Link href="/precos" className={botao.secundario}>Voltar para a tabela de preços</Link>}
      />
      {empresa ? <ImportarPrecos key={empresa.id} empresa={empresa.id} /> : null}
    </>
  );
}
