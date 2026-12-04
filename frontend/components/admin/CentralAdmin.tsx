"use client";

import { CircleAlert, CircleCheck, CircleMinus, RefreshCw } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Cabecalho, Carregando } from "@/components/historico/comum";
import { Alerta, botao, card } from "@/components/ui";
import {
  formatarUsd, useLeituraPeriodica, type Leitura,
  type ComponenteDeSaude, type CustosDaPlataforma, type MetricaDeUso, type SaudeDaPlataforma, type UsoDaPlataforma,
} from "@/lib/admin";
import { formatarNumero, formatarNumeroLivre } from "@/lib/formato";

const SAUDE_MS = 30_000;
const USO_MS = 60_000;
/** O servidor guarda o custo por horas; o front só confere de vez em quando se já há leitura nova. */
const CUSTOS_MS = 15 * 60_000;

const hora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const diaHora = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const tooltip = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)", fontSize: 13 },
  labelStyle: { color: "var(--muted)" },
};
const eixo = { stroke: "var(--muted)", fontSize: 12 };

function SemDados({ texto = "sem dados" }: { texto?: string }) {
  return <span className="inline-block rounded border border-dashed border-border-input px-1.5 text-xs text-muted italic">{texto}</span>;
}

const STATUS: Record<ComponenteDeSaude["status"], { rotulo: string; cor: string; Icone: typeof CircleCheck }> = {
  ok: { rotulo: "Funcionando", cor: "text-success", Icone: CircleCheck },
  falha: { rotulo: "Com falha", cor: "text-danger", Icone: CircleAlert },
  nao_configurado: { rotulo: "Não configurado", cor: "text-muted", Icone: CircleMinus },
};

function Saude({ leitura }: { leitura: Leitura<SaudeDaPlataforma> & { recarregar: () => void } }) {
  const { dados, erro, recarregar } = leitura;
  const falhas = dados?.componentes.filter((c) => c.status === "falha").length ?? 0;
  const fila = dados?.fila;
  return (
    <section aria-labelledby="titulo-saude" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="titulo-saude" className="text-xl font-semibold">Saúde do sistema</h2>
          <p className="text-sm text-muted" aria-live="polite">
            {dados
              ? `${falhas === 0 ? "Tudo respondendo." : falhas === 1 ? "1 componente com falha." : `${falhas} componentes com falha.`} Verificado às ${hora.format(new Date(dados.verificado_em))}, a cada 30 s.`
              : "Sondas do banco, da busca, dos serviços de processamento, do S3 e da fila."}
          </p>
        </div>
        <button type="button" className={botao.pequeno} onClick={recarregar}>
          <RefreshCw aria-hidden="true" className="size-4" strokeWidth={1.75} />
          Verificar agora
        </button>
      </div>
      {erro && !dados ? (
        <Alerta tom="danger" titulo="Saúde indisponível">{erro}</Alerta>
      ) : !dados ? (
        <Carregando rotulo="Verificando o sistema…" />
      ) : (
        <>
          {erro ? <p className="text-sm text-danger">Última verificação falhou: {erro} Mostrando a anterior.</p> : null}
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {dados.componentes.map((c) => {
              const { rotulo, cor, Icone } = STATUS[c.status];
              return (
                <li key={c.chave} className={`${card} flex items-start gap-3 p-4`}>
                  <Icone aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${cor}`} strokeWidth={1.75} />
                  <div className="min-w-0">
                    <p className="font-medium">{c.nome}</p>
                    <p className={`text-sm ${cor}`}>
                      {rotulo}
                      {c.latencia_ms !== null ? <span className="text-muted tabular-nums"> · {formatarNumero(c.latencia_ms, 0)} ms</span> : null}
                    </p>
                    {c.detalhe && c.status === "falha" ? <p className="text-sm text-muted">{c.detalhe}</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className={`${card} p-5`}>
            <h3 className="font-semibold">Fila de extração agora</h3>
            {!fila ? (
              <p className="mt-1 text-sm text-muted">Fila não configurada neste ambiente ou sem resposta.</p>
            ) : (
              <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {([
                  ["Esperando", fila.pendentes, "documentos"],
                  ["Em processamento", fila.em_processamento, "documentos"],
                  ["Agendados", fila.atrasadas, "documentos"],
                  ["Falharam (DLQ)", fila.falhas_dlq, "mensagens"],
                ] as const).map(([rotulo, valor, unidade]) => (
                  <div key={rotulo}>
                    <dt className="text-sm text-muted">{rotulo}</dt>
                    <dd className={`text-2xl font-semibold tabular-nums ${rotulo.startsWith("Falharam") && valor ? "text-danger" : ""}`}>
                      {valor === null ? <SemDados /> : <>{formatarNumero(valor, 0)} <span className="text-sm font-normal text-muted">{unidade}</span></>}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function BarraDoOrcamento({ percentual, previsao }: { percentual: string | null; previsao: string | null }) {
  const gasto = percentual === null ? 0 : Math.min(100, Number(percentual));
  const previsto = previsao === null ? null : Math.min(100, Number(previsao));
  const acima = previsao !== null && Number(previsao) > 100;
  return (
    <div className="grid gap-1.5">
      <div
        role="progressbar"
        aria-label="Orçamento do mês já gasto"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={gasto}
        aria-valuetext={percentual === null ? "sem dados" : `${formatarNumero(Number(percentual), 1)}% gasto`}
        className="relative h-2.5 overflow-hidden rounded-full bg-surface-muted"
      >
        {previsto !== null ? (
          <i className={`absolute inset-y-0 left-0 block rounded-full ${acima ? "bg-danger/30" : "bg-primary/25"}`} style={{ width: `${previsto}%` }} />
        ) : null}
        <i className={`absolute inset-y-0 left-0 block rounded-full ${acima ? "bg-danger" : "bg-primary"}`} style={{ width: `${gasto}%` }} />
      </div>
      <p className="text-sm text-muted">
        {percentual === null ? "sem dados" : `${formatarNumero(Number(percentual), 1)}% gasto`}
        {previsao !== null ? (
          <span className={acima ? "font-medium text-danger" : ""}> · previsão chega a {formatarNumero(Number(previsao), 1)}%{acima ? " (acima do orçamento)" : ""}</span>
        ) : null}
      </p>
    </div>
  );
}

function GraficoDiario({ diario }: { diario: CustosDaPlataforma["diario"] }) {
  const [tabela, setTabela] = useState(false);
  const idTabela = useId();
  const dados = diario.map((d) => ({ ...d, valor: Number(d.total), rotulo: diaMes(d.data) }));
  const algumEstimado = diario.some((d) => d.estimado);
  return (
    <div className={`${card} p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Custo por dia</h3>
        <button type="button" className="text-sm text-primary-text hover:underline focus-visible:outline-2 focus-visible:outline-ring" aria-expanded={tabela} aria-controls={idTabela} onClick={() => setTabela((v) => !v)}>
          {tabela ? "Ver gráfico" : "Ver tabela"}
        </button>
      </div>
      <p className="text-sm text-muted">
        Últimos 30 dias, em dólar (US$).{algumEstimado ? " Barras claras: dia ainda em aberto na AWS, o valor pode mudar." : ""}
      </p>
      {diario.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Sem custo registrado no período.</p>
      ) : tabela ? (
        <div id={idTabela} className="mt-3 max-h-80 overflow-y-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Custo por dia</caption>
            <thead className="sticky top-0 bg-surface-muted text-left text-muted">
              <tr><th scope="col" className="px-3 py-2 font-medium">Dia</th><th scope="col" className="px-3 py-2 text-right font-medium">Custo</th><th scope="col" className="px-3 py-2 font-medium">Situação</th></tr>
            </thead>
            <tbody>
              {[...diario].reverse().map((d) => (
                <tr key={d.data} className="border-t border-border">
                  <td className="px-3 py-1.5 tabular-nums">{diaMes(d.data)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatarUsd(d.total)}</td>
                  <td className="px-3 py-1.5 text-muted">{d.estimado ? "em aberto" : "fechado"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div id={idTabela} className="mt-4 h-56" role="img" aria-label={`Custo por dia, de ${dados[0].rotulo} a ${dados[dados.length - 1].rotulo}. Use "Ver tabela" para os valores.`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dados} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="rotulo" {...eixo} tickLine={false} axisLine={{ stroke: "var(--border-input)" }} interval="preserveStartEnd" minTickGap={16} />
              <YAxis {...eixo} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => formatarNumero(v, 2)} />
              <Tooltip
                {...tooltip}
                cursor={{ fill: "var(--surface-muted)" }}
                formatter={(v, _n, item) => [formatarUsd(Number(v)), (item.payload as { estimado: boolean }).estimado ? "Custo (em aberto)" : "Custo"]}
              />
              <Bar dataKey="valor" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {dados.map((d) => <Cell key={d.data} fill="var(--primary)" fillOpacity={d.estimado ? 0.4 : 1} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function Custos() {
  const { dados, erro } = useLeituraPeriodica<CustosDaPlataforma>("/admin/custos", CUSTOS_MS);
  if (erro && !dados) return <SecaoCustos><Alerta tom="danger" titulo="Custos indisponíveis">{erro}</Alerta></SecaoCustos>;
  if (!dados) return <SecaoCustos><Carregando rotulo="Lendo os custos da AWS…" /></SecaoCustos>;
  const { mes } = dados;
  const maior = Math.max(...dados.por_servico.map((s) => Number(s.total)), 0);
  return (
    <SecaoCustos
      rodape={
        <p className="text-xs text-muted">
          Fonte: AWS Cost Explorer. Lido em {diaHora.format(new Date(dados.atualizado_em))}; a próxima leitura é em{" "}
          {diaHora.format(new Date(dados.proxima_atualizacao))}. A AWS atualiza o custo algumas vezes por dia, com até 24 h de atraso.
        </p>
      }
    >
      {!dados.disponivel ? <Alerta tom="danger" titulo="Custos indisponíveis">{dados.motivo}</Alerta> : null}
      <Alerta tom="warning" titulo="Conta AWS compartilhada">
        {dados.aviso}{" "}
        <details className="mt-1 inline-block">
          <summary className="cursor-pointer text-sm text-primary-text">Serviços somados ({dados.servicos_filtrados.length})</summary>
          <p className="mt-1 text-sm text-muted">{dados.servicos_filtrados.join(" · ")}</p>
        </details>
      </Alerta>

      <dl className="grid gap-4 md:grid-cols-3">
        <div className={`${card} p-5`}>
          <dt className="text-sm text-muted">Gasto no mês, até {diaMes(mes.ate)}</dt>
          <dd className="numero-kpi mt-1 tabular-nums">{mes.total === null ? <SemDados texto="não identificado" /> : formatarUsd(mes.total)}</dd>
        </div>
        <div className={`${card} p-5`}>
          <dt className="text-sm text-muted">Previsão de fechamento do mês</dt>
          <dd className="mt-1">
            {mes.previsao_fim_do_mes === null ? (
              <SemDados texto="sem histórico para prever" />
            ) : (
              <>
                <span className="numero-kpi tabular-nums">{formatarUsd(mes.previsao_fim_do_mes)}</span>
                <span className="block text-xs text-muted">Previsão da AWS, não valor fechado.</span>
              </>
            )}
          </dd>
        </div>
        <div className={`${card} p-5`}>
          <dt className="text-sm text-muted">Orçamento mensal</dt>
          <dd className="mt-1 grid gap-2">
            {mes.orcamento === null ? (
              <>
                <SemDados texto="não configurado" />
                <span className="text-xs text-muted">Defina CUSTO_ORCAMENTO_MENSAL_USD na API.</span>
              </>
            ) : (
              <>
                <span className="numero-kpi tabular-nums">{formatarUsd(mes.orcamento)}</span>
                <BarraDoOrcamento percentual={mes.percentual_orcamento} previsao={mes.percentual_previsao} />
              </>
            )}
          </dd>
        </div>
      </dl>

      {dados.disponivel ? (
        <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
          <GraficoDiario diario={dados.diario} />
          <div className={`${card} p-5`}>
            <h3 className="font-semibold">Por serviço no mês</h3>
            {dados.por_servico.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Nenhum custo no mês até agora.</p>
            ) : (
              <table className="mt-3 w-full text-sm">
                <caption className="sr-only">Custo do mês por serviço da AWS</caption>
                <thead className="text-left text-muted">
                  <tr><th scope="col" className="pb-2 font-medium">Serviço</th><th scope="col" className="pb-2 text-right font-medium">Custo</th></tr>
                </thead>
                <tbody>
                  {dados.por_servico.map((s) => (
                    <tr key={s.servico} className="border-t border-border align-top">
                      <td className="py-2 pr-3">
                        {s.servico}
                        <span aria-hidden="true" className="mt-1 block h-1.5 rounded-full bg-primary" style={{ width: `${maior > 0 ? Math.max(2, (Number(s.total) / maior) * 100) : 0}%` }} />
                      </td>
                      <td className="py-2 text-right whitespace-nowrap tabular-nums">{formatarUsd(s.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : null}
    </SecaoCustos>
  );
}

function SecaoCustos({ children, rodape }: { children: ReactNode; rodape?: ReactNode }) {
  return (
    <section aria-labelledby="titulo-custos" className="flex flex-col gap-4">
      <div>
        <h2 id="titulo-custos" className="text-xl font-semibold">Custos da AWS</h2>
        <p className="text-sm text-muted">Custo de uso bruto, antes dos créditos da AWS, com algumas horas de atraso. Moeda: dólar.</p>
      </div>
      {children}
      {rodape}
    </section>
  );
}

function CartaoDeUso({ m }: { m: MetricaDeUso }) {
  const dados = m.serie.map((p) => ({ instante: p.instante, valor: Number(p.valor) }));
  const periodo = m.janela_horas % 24 === 0 && m.janela_horas > 24 ? `${m.janela_horas / 24} dias` : `${m.janela_horas} h`;
  return (
    <li className={`${card} flex flex-col gap-2 p-4`}>
      <p className="text-sm text-muted">{m.nome}</p>
      <p className="flex items-baseline gap-1.5">
        {m.resumo === null ? (
          <SemDados />
        ) : (
          <>
            <span className="text-2xl font-semibold tabular-nums">{formatarNumeroLivre(Number(m.resumo), 2)}</span>
            <span className="text-sm text-muted">{m.unidade}</span>
          </>
        )}
      </p>
      <p className="text-xs text-muted">{m.resumo_tipo === "soma" ? `Total das últimas ${periodo}` : `Valor mais recente · série de ${periodo}`}</p>
      {dados.length > 1 ? (
        <div className="h-14" role="img" aria-label={`${m.nome} nas últimas ${periodo}`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dados} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <Tooltip
                {...tooltip}
                labelFormatter={(v) => diaHora.format(new Date(String(v)))}
                formatter={(v) => [`${formatarNumeroLivre(Number(v), 2)} ${m.unidade}`, m.nome]}
              />
              <XAxis dataKey="instante" hide />
              <YAxis hide domain={[0, "auto"]} />
              <Area dataKey="valor" type="monotone" stroke="var(--primary)" strokeWidth={2} fill="var(--primary)" fillOpacity={0.12} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : null}
    </li>
  );
}

function Uso() {
  const { dados, erro } = useLeituraPeriodica<UsoDaPlataforma>("/admin/uso", USO_MS);
  return (
    <section aria-labelledby="titulo-uso" className="flex flex-col gap-4">
      <div>
        <h2 id="titulo-uso" className="text-xl font-semibold">Uso da infraestrutura</h2>
        <p className="text-sm text-muted">
          Métricas do CloudWatch, atualizadas a cada minuto{dados ? ` (lidas às ${hora.format(new Date(dados.atualizado_em))})` : ""}. O CloudWatch publica com alguns minutos de atraso; o S3, uma vez por dia.
        </p>
      </div>
      {erro && !dados ? (
        <Alerta tom="danger" titulo="Uso indisponível">{erro}</Alerta>
      ) : !dados ? (
        <Carregando rotulo="Lendo as métricas…" />
      ) : (
        <>
          {!dados.disponivel ? <Alerta tom="danger" titulo="CloudWatch indisponível">{dados.motivo}</Alerta> : null}
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {dados.metricas.map((m) => <CartaoDeUso key={m.chave} m={m} />)}
          </ul>
        </>
      )}
    </section>
  );
}

/** Central administrativa da plataforma: saúde, custo da AWS e uso. Só leitura. */
export function CentralAdmin() {
  const saude = useLeituraPeriodica<SaudeDaPlataforma>("/admin/saude", SAUDE_MS);
  if (saude.semAcesso) {
    return (
      <>
        <Cabecalho titulo="Central administrativa" />
        <Alerta tom="warning" titulo="Sem acesso">
          {saude.erro} Peça a quem administra a plataforma para incluir o seu usuário em ADMIN_PLATAFORMA_UIDS.
        </Alerta>
      </>
    );
  }
  if (!saude.dados && !saude.erro) return <Carregando rotulo="Abrindo a central…" />;
  return (
    <>
      <Cabecalho
        titulo="Central administrativa"
        descricao="Saúde do sistema, custo da AWS e uso da infraestrutura do TRAÇO. Só leitura, visível apenas para a equipe da plataforma."
      />
      <Saude leitura={saude} />
      <Custos />
      <Uso />
    </>
  );
}
