"use client";

import { useEffect } from "react";
import { Building2, CircleDollarSign, Clock3, Files } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ComeceAquiApresentacao } from "@/components/ComeceAqui";
import { card } from "@/components/ui";
import { entrar } from "@/lib/armazenamento";
import type { ObraDeReferenciaDoAcervo, OrcamentoDoAcervo } from "@/lib/acervo";

const ORCAMENTOS: OrcamentoDoAcervo[] = [
  {
    id: "orc-demo-001",
    codigo: "ORC-DEMO-024",
    titulo: "Ampliação de unidade de armazenagem",
    status: "rascunho",
    criado_em: "2026-11-28T14:30:00.000Z",
    total: "2487500.00",
    autor: "Marina Costa",
    n_itens: 42,
    itens_sem_custo: 3,
    cliente: "Cliente demonstrativo",
  },
  {
    id: "orc-demo-002",
    codigo: "ORC-DEMO-023",
    titulo: "Novo armazém graneleiro",
    status: "validado",
    criado_em: "2026-11-27T10:15:00.000Z",
    total: "1820400.00",
    autor: "Rafael Lima",
    n_itens: 36,
    itens_sem_custo: 0,
    cliente: "Cliente fictício",
  },
  {
    id: "orc-demo-003",
    codigo: "ORC-DEMO-022",
    titulo: "Casa de máquinas e recebimento",
    status: "enviado",
    criado_em: "2026-11-25T16:45:00.000Z",
    total: null,
    autor: "Marina Costa",
    n_itens: 18,
    itens_sem_custo: 2,
    cliente: "Empresa exemplo",
  },
];

const OBRAS: ObraDeReferenciaDoAcervo[] = [
  {
    id: 901,
    nome: "Armazém Horizonte · obra fictícia",
    tipologia: "Armazém graneleiro",
    cidade: "Sorriso",
    uf: "MT",
    ano: 2026,
    area_m2: "5000",
    status: "concluida",
    comprimento: "125",
    largura: "40",
    altura: "14",
    capacidade: "62000",
    fundacao: "Estaca hélice contínua",
    arquivo: "ORC_DEMO_R02.xlsx",
  },
  {
    id: 902,
    nome: "Unidade Vale Verde · obra fictícia",
    tipologia: "Unidade de beneficiamento de grãos",
    cidade: "Rio Verde",
    uf: "GO",
    ano: 2025,
    area_m2: "3600",
    status: "concluida",
    comprimento: "90",
    largura: "40",
    altura: "12",
    capacidade: "42000",
    fundacao: "Estaca pré-moldada",
    arquivo: "ORC_DEMO_R01.xlsx",
  },
  {
    id: 903,
    nome: "Silo Primavera · obra fictícia",
    tipologia: "Silo metálico",
    cidade: "Cascavel",
    uf: "PR",
    ano: 2024,
    area_m2: "1800",
    status: "concluida",
    comprimento: null,
    largura: null,
    altura: "22",
    capacidade: "30000",
    fundacao: "Sapata isolada",
    arquivo: "ORC_DEMO_R03.xlsx",
  },
];

const INDICADORES = [
  { rotulo: "Orçamentos no mês", valor: "24", detalhe: "+4 desde a semana passada", icone: Files },
  { rotulo: "Em aberto", valor: "9", detalhe: "rascunhos e enviados", icone: Clock3 },
  { rotulo: "Obras no acervo", valor: "128", detalhe: "referências revisadas", icone: Building2 },
  { rotulo: "Volume orçado", valor: "R$ 8,4 mi", detalhe: "dados demonstrativos", icone: CircleDollarSign },
];

export default function PreviewLogado() {
  useEffect(() => {
    entrar({
      nome: "Denny Vieira",
      email: "denny@exemplo.local",
      empresas: [{ id: "empresa-demo", nome: "Construtora Horizonte · demonstração" }],
      empresaId: "empresa-demo",
    });
  }, []);

  return (
    <>
      <title>Prévia logada | Traço</title>
      <AppShell>
        <p role="note" className="rounded-md border-l-4 border-warning bg-warning-bg px-4 py-3 text-sm text-warning">
          <strong>Prévia local.</strong> Sessão, empresa, obras e valores abaixo são fictícios; nenhuma integração externa está ativa.
        </p>

        <ComeceAquiApresentacao
          empresaNome="Construtora Horizonte · demonstração"
          orcamentos={{ tipo: "pronto", dados: ORCAMENTOS }}
          obras={{ tipo: "pronto", dados: OBRAS }}
        />

        <section aria-labelledby="titulo-visao-geral" className="flex flex-col gap-5">
          <div>
            <p className="text-xs font-medium tracking-wide text-primary uppercase">Visão demonstrativa</p>
            <h2 id="titulo-visao-geral" className="mt-1 text-2xl font-semibold tracking-tight">Resumo do trabalho</h2>
            <p className="mt-1 text-muted">Exemplo de como os indicadores comerciais aparecem após o login.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {INDICADORES.map((item) => (
              <article key={item.rotulo} className={`${card} p-5`}>
                <item.icone aria-hidden="true" className="size-5 text-primary" strokeWidth={1.75} />
                <p className="mt-4 text-xs font-medium tracking-wide text-muted uppercase">{item.rotulo}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{item.valor}</p>
                <p className="mt-1 text-xs text-muted">{item.detalhe}</p>
              </article>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <article className={`${card} p-5`}>
              <h3 className="font-semibold">Situação dos orçamentos</h3>
              <div className="mt-5 flex h-44 items-end gap-3" aria-label="Gráfico demonstrativo de situação dos orçamentos">
                {[58, 42, 76, 31, 67, 49].map((altura, indice) => (
                  <div key={indice} className="flex flex-1 flex-col items-center gap-2">
                    <div className="w-full rounded-t bg-primary" style={{ height: `${altura}%` }} />
                    <span className="text-xs text-muted">S{indice + 1}</span>
                  </div>
                ))}
              </div>
            </article>

            <article className={`${card} p-5`}>
              <h3 className="font-semibold">Atividade recente</h3>
              <ul className="mt-4 divide-y divide-border">
                <li className="py-3"><p className="font-medium">Orçamento salvo</p><p className="text-xs text-muted">Ampliação de unidade de armazenagem · agora</p></li>
                <li className="py-3"><p className="font-medium">Referências comparadas</p><p className="text-xs text-muted">5 obras semelhantes · há 18 min</p></li>
                <li className="py-3"><p className="font-medium">Acervo revisado</p><p className="text-xs text-muted">12 itens aprovados · há 1 h</p></li>
              </ul>
            </article>
          </div>
        </section>
      </AppShell>
    </>
  );
}
