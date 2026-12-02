"use client";

import { FileSpreadsheet, Search } from "lucide-react";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { CadastroFornecedor } from "@/components/historico/CadastroFornecedor";
import { Carregando } from "@/components/historico/comum";
import { DialogoImportar } from "@/components/historico/DialogoImportar";
import { FichaFornecedor } from "@/components/historico/FichaFornecedor";
import { ImportarFornecedores } from "@/components/historico/ImportarFornecedores";
import { FraseGuia } from "@/components/guia/FraseGuia";
import { PainelLateral } from "@/components/PainelLateral";
import { Alerta, botao, campo, card, NaoIdentificado, Texto } from "@/components/ui";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import { useConsultaAcervo } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarCnpj, normalizar, type FornecedorResumo } from "@/lib/historico";
import { rotas } from "@/lib/rotas";

type Situacao = "todos" | "ativos" | "inativos";

const SITUACOES: { valor: Situacao; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "ativos", rotulo: "Ativos" },
  { valor: "inativos", rotulo: "Inativos" },
];

function ImportarPlanilha({ primario = false }: { primario?: boolean }) {
  return (
    <Link href={rotas.fornecedores({ importar: true })} scroll={false} className={primario ? botao.primario : botao.secundario}>
      <FileSpreadsheet aria-hidden="true" className="size-4" />
      Importar planilha
    </Link>
  );
}

export default function Fornecedores() {
  return (
    <Suspense fallback={<Carregando rotulo="Carregando fornecedores…" />}>
      <ListaDeFornecedores />
    </Suspense>
  );
}

function ListaDeFornecedores() {
  const empresa = empresaAtiva(useSessao());
  const consulta = useConsultaAcervo<FornecedorResumo[]>(empresa?.id, "/fornecedores");
  const { ler } = useParametrosUrl();
  const selecionado = ler("id");
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<Situacao>("todos");

  const todos = useMemo(() => (consulta && "dados" in consulta ? consulta.dados : []), [consulta]);
  const contagem = useMemo(() => {
    const ativos = todos.filter((f) => f.ativo).length;
    return { todos: todos.length, ativos, inativos: todos.length - ativos };
  }, [todos]);
  const filtrados = useMemo(() => {
    const termo = normalizar(busca.trim());
    return todos.filter(
      (f) =>
        (situacao === "todos" || (situacao === "ativos") === f.ativo) &&
        (!termo || normalizar(`${f.razao_social} ${f.nome_fantasia ?? ""} ${f.cnpj ?? ""} ${f.cidade ?? ""}`).includes(termo)),
    );
  }, [todos, busca, situacao]);

  const semPrecoTodos = useMemo(() => todos.filter((f) => f.ativo && f.n_insumos === 0), [todos]);
  const semPrecoFiltrados = useMemo(() => filtrados.filter((f) => f.n_insumos === 0), [filtrados]);
  const comPreco = useMemo(() => filtrados.filter((f) => f.n_insumos > 0), [filtrados]);
  const maiorContagem = useMemo(() => Math.max(1, ...todos.map((f) => f.n_insumos)), [todos]);
  const grupos = [
    { id: "sem-preco", titulo: "Sem preço cadastrado", itens: semPrecoFiltrados },
    { id: "com-preco", titulo: "Com preço cadastrado", itens: comPreco },
  ].filter((g) => g.itens.length > 0);

  return (
    <>
      <title>Fornecedores | TRAÇO</title>
      <FraseGuia
        titulo={
          !empresa || !consulta || "erro" in consulta || todos.length === 0
            ? "Fornecedores"
            : semPrecoTodos.length > 0
              ? `${semPrecoTodos.length} ${semPrecoTodos.length === 1 ? "fornecedor está" : "fornecedores estão"} sem preço cadastrado.`
              : "Todos os fornecedores têm preço cadastrado."
        }
        texto="Quem fornece os insumos dos seus orçamentos, com os preços cadastrados e os arquivos vinculados."
        acoes={
          empresa ? (
            <>
              <ImportarPlanilha primario={semPrecoTodos.length > 0} />
              <CadastroFornecedor empresa={empresa.id} />
            </>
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
          <p className="max-w-prose">Nenhum fornecedor cadastrado nesta empresa.</p>
          <p className="max-w-prose text-sm text-muted">Cadastre um a um ou importe uma planilha CSV ou Excel: você confere tudo antes de gravar.</p>
          <ImportarPlanilha primario />
        </div>
      ) : (
        <div className="@container flex flex-col gap-4">
          <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-end @2xl:justify-between">
            <label className="flex w-full flex-col gap-1 text-sm font-medium @2xl:max-w-md">
              Buscar fornecedor
              <span className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Razão social, nome fantasia, CNPJ ou cidade"
                  className={`${campo} h-10 w-full pl-9 font-normal`}
                />
              </span>
            </label>
            <div role="group" aria-label="Situação do fornecedor" className="inline-flex self-start rounded-lg border border-border-input bg-surface p-1 @2xl:self-auto">
              {SITUACOES.map(({ valor, rotulo }) => (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={situacao === valor}
                  onClick={() => setSituacao(valor)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded px-3 text-sm font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-[759px]:min-h-10 ${
                    situacao === valor ? "bg-primary-soft text-primary-text" : "text-muted hover:bg-surface-muted hover:text-foreground"
                  }`}
                >
                  {rotulo}
                  <span className="text-xs tabular-nums opacity-80">{contagem[valor]}</span>
                </button>
              ))}
            </div>
          </div>
          <p aria-live="polite" className="text-sm text-muted">
            {filtrados.length} de {todos.length} fornecedores
          </p>
          {filtrados.length === 0 ? (
            <p className={`${card} p-6 text-muted`}>Nenhum fornecedor com esses filtros.</p>
          ) : (
            <div className="flex flex-col gap-8">
              {grupos.map((g) => (
                <section key={g.id} aria-labelledby={`grupo-${g.id}`}>
                  <h2 id={`grupo-${g.id}`} className="mb-3 text-lg">
                    {g.titulo} <span className="text-sm font-normal text-muted tabular-nums">({g.itens.length})</span>
                  </h2>
                  <div className={`${card} lista-compactavel overflow-hidden max-[759px]:border-0 max-[759px]:bg-transparent`}>
                    <table className="tabela-cartoes w-full text-left text-sm">
                      <caption className="sr-only">{g.titulo}</caption>
                      <thead className="bg-surface-muted text-sm text-muted">
                        <tr>
                          <th scope="col" className="h-10 px-3 font-medium">Fornecedor</th>
                          <th scope="col" data-col-opcional className="h-10 px-3 font-medium">CNPJ</th>
                          <th scope="col" data-col-opcional className="h-10 px-3 font-medium">Local</th>
                          <th scope="col" className="h-10 px-3 font-medium">Insumos com preço</th>
                          <th scope="col" className="h-10 px-3 text-right font-medium">Arquivos</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.itens.map((f) => (
                          <tr
                            key={f.id}
                            className={`relative border-t border-border transition-colors duration-150 ease-out hover:bg-surface-muted focus-within:bg-surface-muted ${
                              selecionado === String(f.id) ? "bg-primary-soft" : ""
                            }`}
                          >
                            <td data-label="Fornecedor" className="px-3 py-2">
                              <div className="min-w-0">
                              <Link
                                href={rotas.fornecedores({ id: f.id })}
                                scroll={false}
                                aria-current={selecionado === String(f.id) ? "true" : undefined}
                                className="inline-flex min-h-6 items-center font-medium text-primary-text after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                              >
                                {f.razao_social}
                              </Link>
                              {f.nome_fantasia ? <span className="block text-xs text-muted">{f.nome_fantasia}</span> : null}
                              {!f.ativo ? <span className="block text-xs text-warning">inativo</span> : null}
                              </div>
                            </td>
                            <td data-label="CNPJ" data-col-opcional className="px-3 py-2 whitespace-nowrap tabular-nums"><Texto valor={formatarCnpj(f.cnpj)} /></td>
                            <td data-label="Local" data-col-opcional className="px-3 py-2">
                              {f.cidade || f.uf ? [f.cidade, f.uf].filter(Boolean).join("/") : <NaoIdentificado />}
                            </td>
                            <td data-label="Insumos com preço" className="px-3 py-2"><BarraDeContagem valor={f.n_insumos} maximo={maiorContagem} /></td>
                            <td data-label="Arquivos" className="px-3 py-2 text-right tabular-nums">{f.n_arquivos}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      <PainelLateral titulo="Fornecedor" descricao="Dados de contato, insumos com preço e arquivos." largura="lg">
        {(id) => <FichaFornecedor id={id} />}
      </PainelLateral>
      {empresa ? (
        <DialogoImportar
          titulo="Importar fornecedores"
          descricao="Envie uma planilha, confira como as colunas foram lidas, corrija o que for preciso e confirme. Nenhum fornecedor entra no cadastro antes da confirmação."
        >
          <ImportarFornecedores key={empresa.id} empresa={empresa.id} />
        </DialogoImportar>
      ) : null}
    </>
  );
}

/** Quantidade com barra proporcional ao fornecedor com mais insumos: a lista mostra de relance quem cobre mais. */
function BarraDeContagem({ valor, maximo }: { valor: number; maximo: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden="true" className="block h-2 w-20 shrink-0 overflow-hidden rounded-full bg-surface-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${valor === 0 ? 0 : Math.max(4, (valor / maximo) * 100)}%` }} />
      </span>
      <span className="tabular-nums">{valor}</span>
    </span>
  );
}
