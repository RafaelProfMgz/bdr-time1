"use client";

import { ArrowRight, FilePenLine, FileText, ListChecks } from "lucide-react";
import Link from "next/link";
import { Suspense, useSyncExternalStore } from "react";
import { PainelMetricas } from "@/components/painel/PainelMetricas";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shadcn/tabs";
import { botao, card, SeloSituacao } from "@/components/ui";
import { rotuloStatus, useConsultaAcervo, type OrcamentosRecentes } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarData, formatarMoeda } from "@/lib/formato";
import { useParametroUrl } from "@/hooks/use-parametro-url";
import { assinarRascunho, lerRascunhoBruto, resumirRascunho } from "@/lib/rascunho-planejar";
import { rotas } from "@/lib/rotas";
import { PainelComercial } from "./PainelComercial";

type Aba = "comercial" | "qualidade";
const ABAS: Aba[] = ["comercial", "qualidade"];

export function Inicio() {
  return (
    <Suspense fallback={<p role="status" className="text-muted">Carregando o início…</p>}>
      <InicioInterno />
    </Suspense>
  );
}

function InicioInterno() {
  const empresa = empresaAtiva(useSessao());
  const [abaUrl, definirAba] = useParametroUrl("aba");
  const aba: Aba = ABAS.includes(abaUrl as Aba) ? (abaUrl as Aba) : "comercial";

  return (
    <div className="flex flex-col gap-6">
      <title>Início | TRAÇO</title>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Início</h1>
          <p className="mt-1 text-muted wrap-anywhere">
            {empresa ? <>Orçamentos e qualidade do acervo de <strong className="font-medium text-foreground">{empresa.nome}</strong>.</> : "Entre numa empresa para ver o início."}
          </p>
        </div>
        <Link href={rotas.projetar()} className={`${botao.primario} self-start`}>
          Novo orçamento
        </Link>
      </header>

      {empresa ? <ContinuarDeOndeParou empresaId={empresa.id} /> : null}

      <Tabs value={aba} onValueChange={(valor) => definirAba(valor === "comercial" ? null : valor)} className="gap-5">
        <TabsList aria-label="Painéis do início" className="grid h-auto w-full max-w-md grid-cols-2">
          <TabsTrigger value="comercial" className="min-h-10">Comercial</TabsTrigger>
          <TabsTrigger value="qualidade" className="min-h-10">Qualidade do acervo</TabsTrigger>
        </TabsList>
        <TabsContent value="comercial" className="outline-none">
          <PainelComercial />
        </TabsContent>
        <TabsContent value="qualidade" className="flex flex-col gap-6 outline-none">
          <PainelMetricas incorporado />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ContinuarDeOndeParou({ empresaId }: { empresaId: string }) {
  const bruto = useSyncExternalStore(assinarRascunho, lerRascunhoBruto, () => null);
  const rascunho = resumirRascunho(bruto);
  const consulta = useConsultaAcervo<OrcamentosRecentes>(empresaId, "/orcamentos?limite=3");

  if (consulta && "erro" in consulta && !rascunho) return null;
  if (!consulta && !rascunho) return null;

  const orcamentos = consulta && "dados" in consulta ? consulta.dados.orcamentos.slice(0, 3) : [];
  const podeVerPrecos = consulta && "dados" in consulta ? consulta.dados.pode_ver_precos : false;
  const semOrcamentos = Boolean(consulta && "dados" in consulta && orcamentos.length === 0);

  if (!rascunho && !orcamentos.length && !semOrcamentos) return null;
  if (!rascunho && semOrcamentos) return <PrimeirosPassos />;

  return (
    <section aria-labelledby="titulo-continuar" className={`${card} p-4 sm:p-5`}>
      <h2 id="titulo-continuar" className="text-lg font-semibold">Continuar de onde parou</h2>
      <ul className="mt-3 flex flex-col divide-y divide-border">
        {rascunho ? (
          <li>
            <Link href={rotas.projetar()} className="group flex min-h-14 items-center gap-3 rounded-md py-2 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              <FilePenLine aria-hidden="true" className="size-5 shrink-0 text-primary-text" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Rascunho no Planejar</span>
                <span className="block truncate text-sm text-muted">
                  {rascunho.pedido || "Conversa em andamento"}{rascunho.temProjeto ? " · obras semelhantes já encontradas" : ""}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-sm font-medium text-primary-text">
                Continuar
                <ArrowRight aria-hidden="true" className="size-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </span>
            </Link>
          </li>
        ) : null}
        {orcamentos.map((o) => (
          <li key={o.id}>
            <Link href={rotas.historico(o.id)} className="group flex min-h-14 items-center gap-3 rounded-md py-2 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              <FileText aria-hidden="true" className="size-5 shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{o.titulo}</span>
                <span className="block text-sm text-muted">
                  {o.codigo} · {formatarData(o.criado_em)}
                  {podeVerPrecos ? <> · {o.total === null ? "total não identificado" : formatarMoeda(Number(o.total))}</> : null}
                </span>
              </span>
              <SeloSituacao status={o.status} rotulo={rotuloStatus(o.status)} />
            </Link>
          </li>
        ))}
      </ul>
      {orcamentos.length ? (
        <p className="mt-2 text-sm">
          <Link href={rotas.historicos()} className="inline-flex min-h-10 items-center font-medium text-primary-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            Ver todos os orçamentos
          </Link>
        </p>
      ) : null}
    </section>
  );
}

const PASSOS = [
  { titulo: "Importe obras anteriores", texto: "São a base das referências: cada obra mostra de qual planilha veio.", href: rotas.obras(), acao: "Abrir obras" },
  { titulo: "Cadastre seus fornecedores", texto: "Importe a planilha de fornecedores da empresa.", href: rotas.fornecedores({ importar: true }), acao: "Importar fornecedores" },
  { titulo: "Importe a tabela de preços", texto: "Os preços entram no orçamento depois de revisados.", href: rotas.precos({ importar: true }), acao: "Importar preços" },
  { titulo: "Planeje o primeiro orçamento", texto: "Descreva o pedido por texto, arquivo ou áudio.", href: rotas.projetar(), acao: "Planejar" },
];

function PrimeirosPassos() {
  return (
    <section aria-labelledby="titulo-passos" className={`${card} p-4 sm:p-5`}>
      <div className="flex items-start gap-3">
        <ListChecks aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-text" />
        <div>
          <h2 id="titulo-passos" className="text-lg font-semibold">Primeiros passos</h2>
          <p className="text-sm text-muted">Esta empresa ainda não tem orçamentos. Estes passos deixam o Planejar pronto para uso.</p>
        </div>
      </div>
      <ol className="mt-3 grid gap-3 sm:grid-cols-2">
        {PASSOS.map((passo, i) => (
          <li key={passo.titulo} className="flex min-w-0 flex-col gap-2 rounded-md border border-border p-3">
            <p className="flex items-center gap-2 font-medium">
              <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary-text tabular-nums">{i + 1}</span>
              {passo.titulo}
            </p>
            <p className="text-sm text-muted">{passo.texto}</p>
            <Link href={passo.href} className={`${botao.secundario} self-start`}>
              {passo.acao}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
