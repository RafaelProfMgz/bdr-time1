"use client";

import { FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CadastroFornecedor } from "@/components/historico/CadastroFornecedor";
import { Cabecalho, Carregando } from "@/components/historico/comum";
import { Alerta, botao, campo, card, NaoIdentificado, Texto } from "@/components/ui";
import { useConsultaAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarCnpj, normalizar, type FornecedorResumo } from "@/lib/historico";
import { TabelaRolavel } from "@/components/TabelaRolavel";

function ImportarPlanilha() {
  return (
    <Link href="/fornecedores/importar" className={botao.secundario}>
      <FileSpreadsheet aria-hidden="true" className="size-4" />
      Importar planilha
    </Link>
  );
}

export default function Fornecedores() {
  const empresa = empresaAtiva(useSessao());
  const consulta = useConsultaAcervo<FornecedorResumo[]>(empresa?.id, "/fornecedores");
  const [busca, setBusca] = useState("");

  const todos = useMemo(() => (consulta && "dados" in consulta ? consulta.dados : []), [consulta]);
  const filtrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    return todos.filter(
      (f) =>
        !termo ||
        normalizar(`${f.razao_social} ${f.nome_fantasia ?? ""} ${f.cnpj ?? ""} ${f.cidade ?? ""}`).includes(termo),
    );
  }, [todos, busca]);

  return (
    <>
      <title>Fornecedores | TRAÇO</title>
      <Cabecalho
        titulo="Fornecedores"
        descricao="Fornecedores da empresa, os insumos que fornecem e os arquivos vinculados (propostas, catálogos, contratos)."
        acoes={
          empresa ? (
            <div className="flex flex-wrap gap-2">
              <ImportarPlanilha />
              <CadastroFornecedor empresa={empresa.id} />
            </div>
          ) : null
        }
      />

      {!empresa ? null : !consulta ? (
        <Carregando rotulo="Carregando fornecedores…" />
      ) : "erro" in consulta ? (
        <Alerta tom="danger" titulo="Fornecedores indisponíveis">
          {consulta.erro}
        </Alerta>
      ) : todos.length === 0 ? (
        <div className={`${card} flex flex-col items-start gap-3 p-6`}>
          <p className="text-muted">Nenhum fornecedor cadastrado nesta empresa. Cadastre um a um ou importe uma planilha CSV ou Excel.</p>
          <ImportarPlanilha />
        </div>
      ) : (
        <>
          <label className={`${card} flex flex-col gap-1 p-4 text-sm font-medium`}>
            Buscar fornecedor
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Razão social, nome fantasia, CNPJ ou cidade"
              className={`${campo} h-10 max-w-xl font-normal`}
            />
            <span aria-live="polite" className="font-normal text-muted">
              {filtrados.length} de {todos.length} fornecedores
            </span>
          </label>
          <TabelaRolavel rotulo="Fornecedores">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <caption className="sr-only">Fornecedores</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-10 px-3 font-medium">Fornecedor</th>
                  <th scope="col" className="h-10 px-3 font-medium">CNPJ</th>
                  <th scope="col" className="h-10 px-3 font-medium">Local</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Insumos</th>
                  <th scope="col" className="h-10 px-3 text-right font-medium">Arquivos</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((f) => (
                  <tr key={f.id} className="relative border-t border-border hover:bg-surface-muted focus-within:bg-surface-muted">
                    <td className="px-3 py-2">
                      <Link
                        href={`/fornecedores/${f.id}`}
                        className="font-medium text-primary after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                      >
                        {f.razao_social}
                      </Link>
                      {f.nome_fantasia ? <span className="block text-xs text-muted">{f.nome_fantasia}</span> : null}
                      {!f.ativo ? <span className="block text-xs text-warning">inativo</span> : null}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs"><Texto valor={formatarCnpj(f.cnpj)} /></td>
                    <td className="px-3 py-2">
                      {f.cidade || f.uf ? [f.cidade, f.uf].filter(Boolean).join("/") : <NaoIdentificado />}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{f.n_insumos}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{f.n_arquivos}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaRolavel>
        </>
      )}
    </>
  );
}
