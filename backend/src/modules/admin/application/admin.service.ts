import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import {
  AVISO_CONTA_COMPARTILHADA, NAO_PERMITIDO, percentual, periodoDoMes, resumirCustos, valorDeMetrica,
  type MetricaMonitorada,
} from "../domain/admin";
import type { FonteDeCustos, FonteDeMetricas, SondaDeSaude } from "./portas";

/** Guarda o último resultado por um tempo e junta chamadas simultâneas numa só. */
export class Memo<T> {
  private valor?: { expira: number; dado: T };
  private emCurso?: Promise<T>;

  constructor(private readonly agora: () => number) {}

  obter(calcular: () => Promise<{ dado: T; validadeMs: number }>): Promise<T> {
    if (this.valor && this.valor.expira > this.agora()) return Promise.resolve(this.valor.dado);
    this.emCurso ??= calcular()
      .then(({ dado, validadeMs }) => {
        this.valor = { expira: this.agora() + validadeMs, dado };
        return dado;
      })
      .finally(() => {
        this.emCurso = undefined;
      });
    return this.emCurso;
  }
}

/** Mensagem segura para a tela: sem ARN, conta ou texto cru da AWS. */
export function motivoDoErro(erro: unknown, acao: string) {
  const nome = erro instanceof Error ? erro.name : "";
  if (/AccessDenied|UnauthorizedOperation|AuthorizationError/i.test(nome)) {
    return `Sem permissão na AWS para ${acao}. Veja a política em infra/README-ADMIN.md.`;
  }
  if (/Credentials|ExpiredToken|InvalidClientTokenId|UnrecognizedClient/i.test(nome)) {
    return "Credenciais da AWS ausentes ou inválidas no servidor.";
  }
  if (/DataUnavailable/i.test(nome)) return "A AWS ainda não tem dados de custo para o período.";
  if (/Abort|Timeout/i.test(nome)) return `A AWS não respondeu a tempo ao ${acao}.`;
  return `Não foi possível ${acao} agora.`;
}

export interface ConfigDaCentral {
  uids: readonly string[];
  servicos: readonly string[];
  orcamentoMensalUsd?: string;
  custoCacheMs: number;
  metricas: MetricaMonitorada[];
}

const USO_CACHE_MS = 60_000;
const SAUDE_CACHE_MS = 10_000;
const ERRO_CACHE_MS = 5 * 60_000;

export class AdminService {
  private readonly memoCustos: Memo<Awaited<ReturnType<AdminService["calcularCustos"]>>>;
  private readonly memoUso: Memo<Awaited<ReturnType<AdminService["calcularUso"]>>>;
  private readonly memoSaude: Memo<Awaited<ReturnType<AdminService["calcularSaude"]>>>;

  constructor(
    private readonly fontes: { custos: FonteDeCustos; metricas: FonteDeMetricas; saude: SondaDeSaude },
    private readonly config: ConfigDaCentral,
    private readonly agora: () => Date = () => new Date(),
  ) {
    const ms = () => this.agora().getTime();
    this.memoCustos = new Memo(ms);
    this.memoUso = new Memo(ms);
    this.memoSaude = new Memo(ms);
  }

  /** Só UIDs do Firebase listados em ADMIN_PLATAFORMA_UIDS. Lista vazia fecha a central. */
  autorizar(ator: Ator) {
    if (!this.config.uids.includes(ator.uid)) throw new ErroAcesso(403, NAO_PERMITIDO);
  }

  async custos(ator: Ator) {
    this.autorizar(ator);
    return this.memoCustos.obter(async () => {
      const dado = await this.calcularCustos();
      return { dado, validadeMs: dado.disponivel ? this.config.custoCacheMs : ERRO_CACHE_MS };
    });
  }

  async uso(ator: Ator) {
    this.autorizar(ator);
    return this.memoUso.obter(async () => {
      const dado = await this.calcularUso();
      return { dado, validadeMs: dado.disponivel ? USO_CACHE_MS : ERRO_CACHE_MS };
    });
  }

  async saude(ator: Ator) {
    this.autorizar(ator);
    return this.memoSaude.obter(async () => ({ dado: await this.calcularSaude(), validadeMs: SAUDE_CACHE_MS }));
  }

  private async calcularCustos() {
    const agora = this.agora();
    const periodo = periodoDoMes(agora);
    const servicos = this.config.servicos;
    const orcamento = this.config.orcamentoMensalUsd ?? null;
    const base = {
      atualizado_em: agora.toISOString(),
      proxima_atualizacao: new Date(agora.getTime() + this.config.custoCacheMs).toISOString(),
      aviso: AVISO_CONTA_COMPARTILHADA,
      servicos_filtrados: [...servicos],
    };
    const [diario, previsao] = await Promise.allSettled([
      this.fontes.custos.diario(periodo.consultaDesde, periodo.amanha, servicos),
      // A previsão começa amanhã: hoje ainda está em aberto no Cost Explorer. No último dia não há o que prever.
      periodo.amanha < periodo.fim
        ? this.fontes.custos.previsao(periodo.amanha, periodo.fim, servicos)
        : Promise.resolve("0"),
    ]);
    if (diario.status === "rejected") {
      return {
        ...base, disponivel: false, motivo: motivoDoErro(diario.reason, "ler o Cost Explorer"), moeda: "USD",
        mes: { inicio: periodo.inicio, ate: periodo.hoje, total: null, previsao_fim_do_mes: null, orcamento,
          percentual_orcamento: null, percentual_previsao: null },
        por_servico: [], diario: [],
      };
    }
    const resumo = resumirCustos(diario.value, agora);
    const restante = previsao.status === "fulfilled" ? previsao.value : null;
    const previsaoFim = restante === null ? null : (Number(resumo.total_do_mes) + Number(restante)).toFixed(2);
    return {
      ...base, disponivel: true, motivo: null, moeda: resumo.moeda,
      mes: {
        inicio: periodo.inicio, ate: periodo.hoje, total: resumo.total_do_mes, previsao_fim_do_mes: previsaoFim,
        orcamento, percentual_orcamento: percentual(resumo.total_do_mes, orcamento),
        percentual_previsao: percentual(previsaoFim, orcamento),
      },
      por_servico: resumo.por_servico,
      diario: resumo.diario,
    };
  }

  private async calcularUso() {
    const agora = this.agora();
    const metricas = this.config.metricas;
    let series: Awaited<ReturnType<FonteDeMetricas["consultar"]>>;
    try {
      series = await this.fontes.metricas.consultar(metricas, agora);
    } catch (erro) {
      return {
        atualizado_em: agora.toISOString(), disponivel: false, motivo: motivoDoErro(erro, "ler o CloudWatch"),
        metricas: metricas.map((m) => ({ chave: m.chave, nome: m.nome, unidade: m.unidade, janela_horas: m.janelaHoras,
          resumo_tipo: m.estatistica === "Sum" ? "soma" : "ultimo", resumo: null, serie: [] })),
      };
    }
    return {
      atualizado_em: agora.toISOString(), disponivel: true, motivo: null,
      metricas: metricas.map((m) => {
        const pontos = series.get(m.chave) ?? [];
        const soma = m.estatistica === "Sum";
        const bruto = pontos.length === 0 ? null
          : soma ? pontos.reduce((total, p) => total + p.valor, 0) : pontos[pontos.length - 1].valor;
        return {
          chave: m.chave, nome: m.nome, unidade: m.unidade, janela_horas: m.janelaHoras,
          resumo_tipo: soma ? "soma" : "ultimo",
          resumo: bruto === null ? null : valorDeMetrica(bruto, m.divisor),
          serie: pontos.map((p) => ({ instante: p.instante, valor: valorDeMetrica(p.valor, m.divisor) })),
        };
      }),
    };
  }

  private async calcularSaude() {
    const agora = this.agora();
    const [componentes, fila] = await Promise.all([
      this.fontes.saude.componentes(),
      this.fontes.saude.fila().catch(() => null),
    ]);
    return { verificado_em: agora.toISOString(), componentes, fila };
  }
}
