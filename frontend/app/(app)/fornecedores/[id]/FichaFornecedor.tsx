"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Arquivos } from "@/components/historico/Arquivos";
import { Carregando, Moeda } from "@/components/historico/comum";
import { Alerta, card, Texto } from "@/components/ui";
import { useConsultaAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarData } from "@/lib/formato";
import { formatarCnpj, type FornecedorDetalhe } from "@/lib/historico";
import { TabelaRolavel } from "@/components/TabelaRolavel";

export function FichaFornecedor() {
  const { id } = useParams<{ id: string }>();
  const empresa = empresaAtiva(useSessao());
  const consulta = useConsultaAcervo<FornecedorDetalhe>(empresa?.id, `/fornecedores/${encodeURIComponent(id)}`);

  if (!empresa) return null;
  if (!consulta) return <Carregando rotulo="Carregando fornecedor…" />;
  if ("erro" in consulta) {
    return (
      <Alerta tom="danger" titulo={consulta.ausente ? "Fornecedor não encontrado" : "Erro ao consultar o fornecedor"}>
        <p>{consulta.erro}</p>
        <Link href="/fornecedores" className="font-medium underline">
          Voltar aos fornecedores
        </Link>
      </Alerta>
    );
  }
  const f = consulta.dados;
  const dados: [string, string | null][] = [
    ["CNPJ", formatarCnpj(f.cnpj)],
    ["Contato", f.contato],
    ["E-mail", f.email],
    ["Telefone", f.telefone],
    ["Cidade", f.cidade || f.uf ? [f.cidade, f.uf].filter(Boolean).join("/") : null],
  ];

  return (
    <>
      <title>{`${f.razao_social} | Fornecedores | TRAÇO`}</title>
      <div>
        <Link href="/fornecedores" className="text-xs text-primary hover:underline">
          Fornecedores
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">{f.razao_social}</h1>
        {f.nome_fantasia ? <p className="mt-1 text-muted">{f.nome_fantasia}</p> : null}
      </div>

      <section aria-label="Dados do fornecedor" className={`${card} p-4`}>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {dados.map(([rotulo, valor]) => (
            <div key={rotulo}>
              <dt className="text-xs text-muted">{rotulo}</dt>
              <dd className="font-medium break-words">
                <Texto valor={valor} />
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="titulo-insumos" className="flex flex-col gap-3">
        <h2 id="titulo-insumos" className="text-lg font-semibold">
          Insumos fornecidos
          <span className="ml-2 text-sm font-normal text-muted">{f.precos.length} preços</span>
        </h2>
        {!f.pode_ver_precos ? (
          <p className="text-sm text-muted">Os preços aparecem só para quem tem permissão de ver custos e preços.</p>
        ) : null}
        {f.precos.length === 0 ? (
          <p className="text-sm text-muted">Nenhum insumo com preço deste fornecedor.</p>
        ) : (
          <TabelaRolavel rotulo="Insumos e preços do fornecedor">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">Insumos e preços do fornecedor</caption>
              <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="h-10 px-3 font-medium">Insumo</th>
                  <th scope="col" className="h-10 px-3 font-medium">Código no fornecedor</th>
                  {f.pode_ver_precos ? <th scope="col" className="h-10 px-3 text-right font-medium">Preço</th> : null}
                  <th scope="col" className="h-10 px-3 font-medium">Vigente desde</th>
                </tr>
              </thead>
              <tbody>
                {f.precos.map((p) => (
                  <tr key={`${p.insumo_id}-${p.vigente_desde}`} className="border-t border-border">
                    <td className="px-3 py-1.5">
                      {p.descricao} <span className="text-muted">({p.unidade})</span>
                    </td>
                    <td className="px-3 py-1.5 font-mono text-xs"><Texto valor={p.codigo_no_fornecedor} /></td>
                    {f.pode_ver_precos ? (
                      <td className="px-3 py-1.5 text-right"><Moeda valor={p.preco} /></td>
                    ) : null}
                    <td className="px-3 py-1.5 tabular-nums">{formatarData(p.vigente_desde)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaRolavel>
        )}
      </section>

      <Arquivos empresa={empresa.id} entidade="fornecedor" entidadeId={f.id} titulo="Arquivos do fornecedor" />
    </>
  );
}
