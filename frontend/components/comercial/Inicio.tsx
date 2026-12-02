"use client";

import { FilePenLine, FileText, ListChecks } from "lucide-react";
import Link from "next/link";
import { Suspense, useMemo, useSyncExternalStore } from "react";
import { FraseGuia } from "@/components/guia/FraseGuia";
import { LinhaDeCota } from "@/components/guia/LinhaDeCota";
import { PainelMetricas } from "@/components/painel/PainelMetricas";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shadcn/tabs";
import { botao, card, SeloSituacao } from "@/components/ui";
import { rotuloStatus, useConsultaAcervo, type OrcamentoDoAcervo, type OrcamentosRecentes } from "@/lib/acervo";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { ABERTAS, GANHAS, PERDIDAS, prazoMedioDias, taxaConversao } from "@/lib/comercial/metrics";
import { daApi, type PropostaDaApi, type PropostaDetalhada } from "@/lib/comercial/proposal-details";
import { formatarData, formatarMoeda, formatarNumero, formatarPct } from "@/lib/formato";
import { useParametroUrl } from "@/hooks/use-parametro-url";
import type { Painel } from "@/lib/painel";
import { assinarRascunho, lerRascunhoBruto, resumirRascunho, type ResumoDoRascunho } from "@/lib/rascunho-planejar";
import { rotas } from "@/lib/rotas";
import { PainelComercial } from "./PainelComercial";

type Aba = "comercial" | "qualidade";
const ABAS: Aba[] = ["comercial", "qualidade"];

const ETAPAS = ["Pedido", "Rascunho", "Validado", "Enviado", "Decisão"];
const ETAPA_DO_STATUS: Record<string, number> = { rascunho: 1, validado: 2, enviado: 3, aprovado: 4, recusado: 4 };
const DIAS_SEM_RESPOSTA = 7;

const inteiro = (n: number) => formatarNumero(n, 0);
const plural = (n: number, um: string, varios: string) => `${inteiro(n)} ${n === 1 ? um : varios}`;

function diasDesde(data: string) {
  const ms = Date.now() - Date.parse(data);
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86400000)) : 0;
}

function saudacao(nome: string | undefined) {
  const hora = new Date().getHours();
  const periodo = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
  const primeiro = nome && !nome.includes("@") ? nome.trim().split(/\s+/)[0] : "";
  return primeiro ? `${periodo}, ${primeiro}.` : `${periodo}.`;
}

export function Inicio() {
  return (
    <Suspense fallback={<p role="status" className="text-muted">Carregando o início…</p>}>
      <InicioInterno />
    </Suspense>
  );
}

type Foco = { titulo: string; texto: string; acao: string; href: string; etapa: number; rotulo: string };

function escolherFoco(rascunho: ResumoDoRascunho | null, orcamentos: OrcamentoDoAcervo[], podeVerPrecos: boolean): Foco | null {
  if (rascunho) {
    return {
      titulo: "Seu pedido no Planejar está esperando você.",
      texto: rascunho.pedido || "Há uma conversa em andamento.",
      acao: "Continuar o pedido",
      href: rotas.projetar(),
      etapa: 0,
      rotulo: "Etapas do pedido em andamento",
    };
  }
  const abertos = orcamentos.filter((o) => o.status === "rascunho" || o.status === "validado");
  const semCusto = podeVerPrecos ? abertos.find((o) => o.itens_sem_custo > 0) : undefined;
  if (semCusto) {
    return {
      titulo: `Falta${semCusto.itens_sem_custo === 1 ? "" : "m"} ${plural(semCusto.itens_sem_custo, "preço", "preços")} em ${semCusto.titulo}.`,
      texto: `Orçamento ${semCusto.codigo}. O resto já está no rascunho.`,
      acao: "Preencher o que falta",
      href: rotas.historico(semCusto.id),
      etapa: ETAPA_DO_STATUS[semCusto.status] ?? 1,
      rotulo: `Etapas do orçamento ${semCusto.codigo}`,
    };
  }
  const rascunhoSalvo = abertos.find((o) => o.status === "rascunho");
  if (rascunhoSalvo) {
    return {
      titulo: `Revise ${rascunhoSalvo.titulo} para validar.`,
      texto: `Orçamento ${rascunhoSalvo.codigo}, criado em ${formatarData(rascunhoSalvo.criado_em)}.`,
      acao: "Abrir o orçamento",
      href: rotas.historico(rascunhoSalvo.id),
      etapa: 1,
      rotulo: `Etapas do orçamento ${rascunhoSalvo.codigo}`,
    };
  }
  const validado = abertos[0];
  if (validado) {
    return {
      titulo: `${validado.titulo} está validado e pronto para enviar.`,
      texto: `Orçamento ${validado.codigo}.`,
      acao: "Abrir o orçamento",
      href: rotas.historico(validado.id),
      etapa: 2,
      rotulo: `Etapas do orçamento ${validado.codigo}`,
    };
  }
  const enviado = orcamentos.find((o) => o.status === "enviado");
  if (enviado) {
    return {
      titulo: `${enviado.titulo} foi enviado. Falta a resposta do cliente.`,
      texto: `Orçamento ${enviado.codigo}, criado há ${plural(diasDesde(enviado.criado_em), "dia", "dias")}.`,
      acao: "Abrir o orçamento",
      href: rotas.historico(enviado.id),
      etapa: 3,
      rotulo: `Etapas do orçamento ${enviado.codigo}`,
    };
  }
  return null;
}

function InicioInterno() {
  const sessao = useSessao();
  const empresa = empresaAtiva(sessao);
  const [abaUrl, definirAba] = useParametroUrl("aba");
  const aba: Aba = ABAS.includes(abaUrl as Aba) ? (abaUrl as Aba) : "comercial";
  const bruto = useSyncExternalStore(assinarRascunho, lerRascunhoBruto, () => null);
  const rascunho = resumirRascunho(bruto);
  const recentes = useConsultaAcervo<OrcamentosRecentes>(empresa?.id, "/orcamentos?limite=10");
  const painel = useConsultaAcervo<Painel>(empresa?.id, "/painel");
  const propostas = useConsultaAcervo<PropostaDaApi[]>(empresa?.id, "/propostas");

  const orcamentos = recentes && "dados" in recentes ? recentes.dados.orcamentos : [];
  const podeVerPrecos = recentes && "dados" in recentes ? recentes.dados.pode_ver_precos : false;
  const semOrcamentos = Boolean(recentes && "dados" in recentes && orcamentos.length === 0);
  const foco = escolherFoco(rascunho, orcamentos, podeVerPrecos);
  const pendentes = painel && "dados" in painel ? painel.dados.revisao.pendentes : 0;
  const lista = useMemo(() => (propostas && "dados" in propostas ? propostas.dados.map(daApi) : []), [propostas]);

  if (!empresa) {
    return (
      <div className="flex flex-col gap-6">
        <title>Início | TRAÇO</title>
        <FraseGuia titulo="Entre numa empresa para ver o início." />
      </div>
    );
  }

  const aguardando = recentes === null;
  const tarefas = montarTarefas(orcamentos, podeVerPrecos, pendentes);
  const titulo = foco
    ? foco.titulo
    : semOrcamentos
      ? "Comece pelas obras anteriores."
      : aguardando
        ? "Carregando o início."
        : "Nada pendente. Pronto para o próximo orçamento?";
  const texto = foco
    ? foco.texto
    : semOrcamentos
      ? "Esta empresa ainda não tem orçamentos. Os passos abaixo deixam o Planejar pronto para uso."
      : "Os orçamentos em andamento e as tarefas do dia aparecem aqui.";

  return (
    <div data-inicio className="flex flex-col gap-8">
      <title>Início | TRAÇO</title>
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted wrap-anywhere">
          {saudacao(sessao?.nome)} <span className="sr-only">Empresa </span>{empresa.nome}
        </p>
        <FraseGuia
          titulo={titulo}
          texto={texto}
          acoes={
            <>
              {foco ? (
                <Link href={foco.href} className={botao.primario}>{foco.acao}</Link>
              ) : (
                <Link href={rotas.projetar()} className={botao.primario}>Novo orçamento</Link>
              )}
              {foco || orcamentos.length ? (
                <Link href={rotas.historicos()} className="inline-flex min-h-10 items-center font-medium text-primary-text underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  Ver todos os orçamentos
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      {semOrcamentos && !rascunho ? <PrimeirosPassos /> : null}

      <div className="inicio-painel">
        <div className="inicio-a flex flex-col gap-8">
          {foco ? <LinhaDeCota etapas={ETAPAS} atual={foco.etapa} rotulo={foco.rotulo} /> : null}
          {tarefas.length ? (
            <section aria-labelledby="titulo-hoje">
              <h2 id="titulo-hoje" className="flex items-baseline gap-2 text-lg font-semibold">
                Para hoje
                <span className="text-sm font-normal text-muted">{plural(tarefas.length, "coisa", "coisas")}</span>
              </h2>
              <ul className="mt-2 flex flex-col divide-y divide-border">
                {tarefas.map((t) => (
                  <li key={t.chave} className="grid grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-4 sm:grid-cols-[1.5rem_minmax(0,1fr)_auto] sm:gap-x-4">
                    <span aria-hidden="true" className={`size-5 rounded-full border-2 ${t.urgente ? "border-accent bg-accent/25" : "border-border-input"}`} />
                    <div className="min-w-0">
                      <p className="font-semibold wrap-anywhere">{t.titulo}</p>
                      <p className="text-sm text-muted wrap-anywhere">{t.texto}</p>
                    </div>
                    <Link href={t.href} className={`${botao.secundario} col-start-2 justify-self-start sm:col-start-3`}>{t.acao}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <ContinuarDeOndeParou rascunho={rascunho} orcamentos={orcamentos.slice(0, 3)} podeVerPrecos={podeVerPrecos} />
        </div>
        <AnoEmNumeros lista={lista} />
      </div>

      <section aria-labelledby="titulo-detalhes" className="flex flex-col gap-4">
        <h2 id="titulo-detalhes" className="text-lg font-semibold">Detalhes da empresa</h2>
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
      </section>
    </div>
  );
}

type Tarefa = { chave: string; titulo: string; texto: string; acao: string; href: string; urgente?: boolean };

function montarTarefas(orcamentos: OrcamentoDoAcervo[], podeVerPrecos: boolean, pendentes: number): Tarefa[] {
  const tarefas: Tarefa[] = [];
  for (const o of orcamentos) {
    if (o.status !== "enviado") continue;
    const dias = diasDesde(o.criado_em);
    if (dias < DIAS_SEM_RESPOSTA) continue;
    tarefas.push({
      chave: `resposta-${o.id}`,
      titulo: `${o.titulo} foi criado há ${plural(dias, "dia", "dias")}`,
      texto: `Orçamento ${o.codigo}${podeVerPrecos && o.total !== null ? `, ${formatarMoeda(Number(o.total))}` : ""}.`,
      acao: "Ver orçamento",
      href: rotas.historico(o.id),
      urgente: true,
    });
  }
  if (podeVerPrecos) {
    for (const o of orcamentos) {
      if (o.status === "enviado" || o.status === "aprovado" || o.status === "recusado" || o.itens_sem_custo === 0) continue;
      tarefas.push({
        chave: `custo-${o.id}`,
        titulo: `${o.titulo} tem ${plural(o.itens_sem_custo, "item sem preço", "itens sem preço")}`,
        texto: `Orçamento ${o.codigo}. Sem o preço, o total fica incompleto.`,
        acao: "Preencher preços",
        href: rotas.historico(o.id),
      });
    }
  }
  if (pendentes > 0) {
    tarefas.push({
      chave: "revisao",
      titulo: `${plural(pendentes, "linha espera", "linhas esperam")} conferência`,
      texto: "Só linha conferida entra nos orçamentos como referência.",
      acao: "Conferir linhas",
      href: rotas.revisao(),
    });
  }
  return tarefas.slice(0, 5);
}

function AnoEmNumeros({ lista }: { lista: PropostaDetalhada[] }) {
  const dados = useMemo(() => {
    if (!lista.length) return null;
    const atual = new Date().getFullYear();
    const anos = [...new Set([...lista.map((p) => p.ano), atual])].sort();
    const doAno = lista.filter((p) => p.ano === atual);
    const anterior = anos.filter((a) => a < atual).pop() ?? null;
    const ganhas = doAno.filter((p) => GANHAS.includes(p.status)).length;
    const perdidas = doAno.filter((p) => PERDIDAS.includes(p.status)).length;
    return {
      atual,
      anterior,
      conv: taxaConversao(doAno),
      convAnterior: anterior === null ? null : taxaConversao(lista.filter((p) => p.ano === anterior)),
      ganhas,
      decididas: ganhas + perdidas,
      abertas: doAno.filter((p) => ABERTAS.includes(p.status)).length,
      total: doAno.length,
      prazo: prazoMedioDias(doAno),
      barras: anos.slice(-6).map((a) => ({ ano: a, total: lista.filter((p) => p.ano === a).length })),
    };
  }, [lista]);

  if (!dados) return null;
  const maior = Math.max(...dados.barras.map((b) => b.total), 1);
  const descricao = dados.barras.map((b) => `${b.ano}, ${inteiro(b.total)}`).join(". ");

  return (
    <div className="inicio-b flex flex-col gap-8">
      <section aria-labelledby="titulo-ano" className={`${card} flex flex-col gap-2 p-5 sm:p-6`}>
        <h2 id="titulo-ano" className="text-lg font-semibold">Seu ano até agora</h2>
        {dados.conv === null ? (
          <p className="text-muted">Ainda não há proposta decidida em {dados.atual} para calcular a conversão.</p>
        ) : (
          <>
            <p className="text-muted">
              <strong className="block text-5xl leading-none font-bold tracking-tight text-foreground tabular-nums">{formatarPct(dados.conv * 100, 0)}</strong>
              das propostas decididas viraram obra
            </p>
            <p className="text-sm text-muted">
              {dados.convAnterior !== null ? `Eram ${formatarPct(dados.convAnterior * 100, 0)} em ${dados.anterior}. ` : ""}
              Conta: {inteiro(dados.ganhas)} ganhas de {inteiro(dados.decididas)} decididas.
            </p>
          </>
        )}
        <div className="inicio-barras" role="img" aria-label={`Propostas por ano: ${descricao}.`}>
          {dados.barras.map((b, k) => (
            <div key={b.ano}>
              <span>{inteiro(b.total)}</span>
              <i style={{ "--h": `${(b.total / maior) * 100}%`, "--k": k } as React.CSSProperties} data-atual={b.ano === dados.atual ? "" : undefined} />
              <small>{b.ano}</small>
            </div>
          ))}
        </div>
        <Link href={rotas.inicio("qualidade")} className="inline-flex min-h-10 items-center self-start font-medium text-primary-text underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          Ver se os dados estão completos
        </Link>
      </section>

      <section aria-labelledby="titulo-numeros">
        <h2 id="titulo-numeros" className="text-lg font-semibold">Em {dados.atual}</h2>
        <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-5">
          <Numero valor={inteiro(dados.total)} rotulo={dados.total === 1 ? "proposta" : "propostas"} />
          <Numero valor={inteiro(dados.ganhas)} rotulo={dados.ganhas === 1 ? "virou obra" : "viraram obra"} />
          <Numero valor={inteiro(dados.abertas)} rotulo="ainda em aberto" />
          <Numero valor={dados.prazo === null ? "Não identificado" : `${inteiro(dados.prazo)} dias`} rotulo="da solicitação à validação" />
        </dl>
      </section>
    </div>
  );
}

function Numero({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    <div className="min-w-0">
      <dd className="text-[1.75rem] leading-tight font-bold tracking-tight tabular-nums wrap-anywhere">{valor}</dd>
      <dt className="text-sm text-muted">{rotulo}</dt>
    </div>
  );
}

function ContinuarDeOndeParou({ rascunho, orcamentos, podeVerPrecos }: { rascunho: ResumoDoRascunho | null; orcamentos: OrcamentoDoAcervo[]; podeVerPrecos: boolean }) {
  if (!rascunho && !orcamentos.length) return null;
  const linha = "group flex min-h-14 items-center gap-3 rounded-md py-2 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
  return (
    <section aria-labelledby="titulo-continuar">
      <h2 id="titulo-continuar" className="text-lg font-semibold">Continuar de onde parou</h2>
      <ul className="mt-2 flex flex-col divide-y divide-border">
        {rascunho ? (
          <li>
            <Link href={rotas.projetar()} className={linha}>
              <FilePenLine aria-hidden="true" className="size-5 shrink-0 text-primary-text" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Rascunho no Planejar</span>
                <span className="block truncate text-sm text-muted">
                  {rascunho.pedido || "Conversa em andamento"}{rascunho.temProjeto ? ". Obras semelhantes já encontradas." : ""}
                </span>
              </span>
              <span className="text-sm font-medium text-primary-text underline-offset-4 group-hover:underline">Continuar</span>
            </Link>
          </li>
        ) : null}
        {orcamentos.map((o) => (
          <li key={o.id}>
            <Link href={rotas.historico(o.id)} className={linha}>
              <FileText aria-hidden="true" className="size-5 shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{o.titulo}</span>
                <span className="block text-sm text-muted">
                  {o.codigo}, {formatarData(o.criado_em)}
                  {podeVerPrecos ? <>, {o.total === null ? "total não identificado" : formatarMoeda(Number(o.total))}</> : null}
                </span>
              </span>
              <SeloSituacao status={o.status} rotulo={rotuloStatus(o.status)} />
            </Link>
          </li>
        ))}
      </ul>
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
    <section aria-labelledby="titulo-passos" className="max-w-3xl">
      <h2 id="titulo-passos" className="flex items-center gap-2 text-lg font-semibold">
        <ListChecks aria-hidden="true" className="size-5 text-primary-text" />
        Primeiros passos
      </h2>
      <ol className="mt-2 flex flex-col divide-y divide-border">
        {PASSOS.map((passo, i) => (
          <li key={passo.titulo} className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-4 sm:grid-cols-[1.75rem_minmax(0,1fr)_auto]">
            <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary-text tabular-nums">{i + 1}</span>
            <div className="min-w-0">
              <p className="font-semibold">{passo.titulo}</p>
              <p className="text-sm text-muted">{passo.texto}</p>
            </div>
            <Link href={passo.href} className={`${botao.secundario} col-start-2 justify-self-start sm:col-start-3`}>{passo.acao}</Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
