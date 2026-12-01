import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import {
  avaliarPrecos, CAMPOS_PRECO, CATEGORIAS_DESTINO, chaveDaCategoria, interpretarPreco, lerData, lerDecisoes, lerParametros,
  modoDoTipo, MODOS_PRECO, pendenciasDoLote, sugerirCategoria, TIPO_DO_MODO,
  type AcaoConflito, type CampoPreco, type ContextoPreco, type Convencao, type DecisoesPreco, type FornecedorDoCadastro,
  type ModoPreco, type ParametrosPreco, type PrecoAvaliado, type ValoresDoPreco, type VigenciaCadastrada,
} from "../domain/importacao-precos";
import { chaveDoLote, contar, linhasDoLote, prefixo, sha256, type LeituraDoLote, type LinhaDoLote } from "../domain/importacao/lote";
import { errosDoMapeamento, sugerirMapeamento, type Mapeamento } from "../domain/importacao/mapeamento";
import type { CelulaLida, OpcoesLeitura } from "../domain/importacao/planilha";
import type {
  ArquivoDaImportacao, LeitorDePlanilha, LoteGuardado, LotesTransacao, MudancaDaLinha, NovoLote, OrigemDaLinha, ResultadoDoLote,
} from "./importacao/lotes";
import type { SessaoEmpresa } from "./precos.service";

/** Importar e confirmar exigem as duas: gerenciar insumos e preços de fornecedor, e ver preços. */
export const PERMISSAO_IMPORTAR_PRECOS = "insumo:gerenciar";
export const PERMISSAO_VER_PRECOS = "preco:ver";
const AMOSTRA = 10;

/** Origem gravada na auditoria: lote, arquivo, aba, linha, texto original das células e campos corrigidos na prévia. */
export interface OrigemDoPreco extends OrigemDaLinha {
  original: Record<string, string | null>;
  editados: string[];
}

export interface ImportacaoPrecosTransacao extends LotesTransacao {
  /** Insumos pelos códigos e ids citados, fornecedores da empresa e preços já cadastrados desses insumos. */
  contexto(codigos: string[], insumoIds: string[]): Promise<Omit<ContextoPreco, "modo" | "parametros">>;
  /** Tira a conferência das linhas: a leitura dos números mudou. */
  limparConferencias(loteId: string): Promise<void>;
  criarReferencia(lote: LoteGuardado, valores: ValoresDoPreco, origem: OrigemDoPreco, usuarioId: string): Promise<string | undefined>;
  criarInsumo(valores: ValoresDoPreco, origem: OrigemDoPreco, usuarioId: string): Promise<string | undefined>;
  criarPrecoFornecedor(insumoId: string, fornecedorId: string, valores: ValoresDoPreco, origem: OrigemDoPreco,
    usuarioId: string): Promise<string | undefined>;
  substituirPreco(existente: VigenciaCadastrada, valores: ValoresDoPreco, justificativa: string, origem: OrigemDoPreco,
    usuarioId: string): Promise<boolean>;
}

export interface ImportacaoPrecosRepositorio {
  transacao<T>(
    ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: ImportacaoPrecosTransacao, sessao: SessaoEmpresa) => Promise<T>,
  ): Promise<T>;
}

export interface PendenciaDePreco {
  /** `null`: pendência do lote inteiro (parâmetros). */
  numero: number | null;
  campo: string | null;
  mensagem: string;
}

export type ResultadoCriacao =
  | { lote: object; criado: boolean }
  | { mapeamentoInvalido: { campo: string; mensagem: string }[] };
export type ResultadoEdicao = { lote: object } | { invalido: string };
export type ResultadoConfirmacao = { lote: object } | { pendencias: PendenciaDePreco[] };

export interface PedidoDeParametros {
  convencao_decimal?: Convencao | null;
  moeda?: "BRL" | null;
  fornecedor_id?: string | null;
  vigente_desde?: string | null;
  categorias?: Record<string, string | null>;
}

export interface PedidoDeLinha {
  valores?: Partial<Record<CampoPreco, string | null>>;
  excluida?: boolean;
  conferido?: boolean;
  insumo?: string | null;
  fornecedor_id?: string | null;
  acao?: AcaoConflito | null;
  justificativa?: string | null;
}

const textoOriginal = (celula: CelulaLida | null | undefined) => celula ? celula.texto : null;

function linhaDaResposta(modo: ModoPreco, avaliado: PrecoAvaliado, confirmado: boolean) {
  const { linha, valores, decisoes, mensagens, status, pendente, conferir, insumo, fornecedor, existente, conflito } = avaliado;
  const campos = CAMPOS_PRECO[modo].map(({ campo }) => campo);
  return {
    numero: linha.numero,
    status,
    pendente: confirmado ? false : pendente,
    excluida: linha.excluida,
    conferir,
    conferido: decisoes.conferido,
    acao: linha.acao,
    justificativa: decisoes.justificativa,
    original: Object.fromEntries(campos.map((campo) => [campo, textoOriginal(linha.celulas[campo])])),
    valores,
    editados: campos.filter((campo) => Object.hasOwn(linha.edicoes, campo)),
    mensagens,
    insumo: insumo === "novo"
      ? { id: null, codigo: valores.codigo_insumo, descricao: valores.descricao, unidade: valores.unidade, novo: true }
      : insumo && { id: insumo.id, codigo: insumo.codigo, descricao: insumo.descricao, unidade: insumo.unidade, novo: false },
    insumo_escolhido: decisoes.insumo,
    fornecedor: fornecedor && { id: fornecedor.id, razao_social: fornecedor.razao_social },
    fornecedor_escolhido: decisoes.fornecedor_id,
    existente: existente && { id: existente.id, preco: existente.preco, vigente_desde: existente.vigente_desde },
    conflito,
    resultado: linha.resultado,
    preco_id: linha.entidade_id,
  };
}

/** Importação da tabela de preços por planilha, nos dois destinos: referência histórica e preços de fornecedor. */
export class ImportacaoPrecosService {
  constructor(private readonly repositorio: ImportacaoPrecosRepositorio, private readonly ler: LeitorDePlanilha) {}

  private transacao<T>(ator: Ator, empresa: string | undefined,
    executar: (tx: ImportacaoPrecosTransacao, sessao: SessaoEmpresa) => Promise<T>) {
    return this.repositorio.transacao(ator, empresa, PERMISSAO_IMPORTAR_PRECOS, async (tx, sessao) => {
      if (!sessao.permissoes.includes(PERMISSAO_VER_PRECOS)) throw new ErroAcesso(403, "Sem permissão");
      return executar(tx, sessao);
    });
  }

  /** Abas, cabeçalho, amostra e mapeamento sugerido para o modo. Nada é guardado. */
  async lerArquivo(ator: Ator, empresa: string | undefined, modo: ModoPreco, arquivo: ArquivoDaImportacao, opcoes: OpcoesLeitura) {
    await this.transacao(ator, empresa, async () => undefined);
    const tabela = await this.ler(arquivo.nome, arquivo.conteudo, opcoes);
    const campos = CAMPOS_PRECO[modo];
    return {
      modo, formato: tabela.formato, abas: tabela.abas, aba: tabela.aba, separador: tabela.separador,
      linha_cabecalho: tabela.linha_cabecalho,
      cabecalhos: tabela.cabecalhos.map((nome, coluna) => ({ coluna, nome })),
      amostra: tabela.linhas.slice(0, AMOSTRA).map(({ numero, celulas }) => ({ numero, celulas: celulas.map(textoOriginal) })),
      total_linhas: tabela.linhas.length,
      mapeamento: sugerirMapeamento(tabela.cabecalhos, campos),
      campos: campos.map(({ campo, rotulo, obrigatorio }) => ({ campo, rotulo, obrigatorio })),
      alertas: tabela.alertas,
    };
  }

  /** Cria o lote em revisão; o mesmo arquivo, modo, leitura e mapeamento devolvem o lote que já existe. */
  async criar(
    ator: Ator, empresa: string | undefined, modo: ModoPreco, arquivo: ArquivoDaImportacao, opcoes: OpcoesLeitura, enviado?: Mapeamento,
  ): Promise<ResultadoCriacao> {
    await this.transacao(ator, empresa, async () => undefined);
    const tabela = await this.ler(arquivo.nome, arquivo.conteudo, opcoes);
    const campos = CAMPOS_PRECO[modo];
    const mapeamento = enviado ?? sugerirMapeamento(tabela.cabecalhos, campos);
    const invalidos = errosDoMapeamento(mapeamento, campos, tabela.cabecalhos.length);
    if (invalidos.length) return { mapeamentoInvalido: invalidos };
    const leitura: LeituraDoLote = {
      formato: tabela.formato, aba: tabela.aba, linha_cabecalho: tabela.linha_cabecalho, separador: tabela.separador,
    };
    const tipo = TIPO_DO_MODO[modo];
    const hash = sha256(arquivo.conteudo);
    const novo: NovoLote = {
      ...leitura, tipo, chave: chaveDoLote(tipo, hash, leitura, mapeamento, campos),
      nome_arquivo: arquivo.nome.slice(0, 255), arquivo: arquivo.conteudo, sha256: hash, cabecalhos: tabela.cabecalhos,
      mapeamento: Object.fromEntries(campos.map(({ campo }) => [campo, mapeamento[campo] ?? null])),
      alertas: tabela.alertas, linhas: linhasDoLote(tabela, mapeamento),
    };
    return this.transacao(ator, empresa, async (tx, sessao) => {
      const { id, criado } = await tx.criarLote(novo, sessao.usuarioId);
      return { lote: await this.montar(tx, { ...(await tx.lote(tipo, id))!, tipo }), criado };
    });
  }

  detalhar(ator: Ator, empresa: string | undefined, id: string) {
    return this.transacao(ator, empresa, async (tx) => this.montar(tx, await this.loteOu404(tx, id)));
  }

  /** Parâmetros do lote: convenção decimal, moeda, fornecedor e vigência do lote e categorias confirmadas. */
  definirParametros(ator: Ator, empresa: string | undefined, id: string, pedido: PedidoDeParametros) {
    return this.transacao(ator, empresa, async (tx): Promise<ResultadoEdicao> => {
      const lote = await this.loteEditavel(tx, id);
      const modo = modoDoTipo(lote.tipo)!;
      const atuais = lerParametros(lote.parametros);
      if (pedido.vigente_desde && lerData(pedido.vigente_desde) === null) {
        return { invalido: "A vigência do lote deve ser uma data válida (AAAA-MM-DD)." };
      }
      if (modo === "referencia" && (pedido.fornecedor_id || pedido.vigente_desde)) {
        return { invalido: "Fornecedor e vigência do lote só valem na importação de preços de fornecedor." };
      }
      const categorias = { ...atuais.categorias };
      for (const [chave, destino] of Object.entries(pedido.categorias ?? {})) {
        if (destino === null) {
          delete categorias[chave];
        } else if (!CATEGORIAS_DESTINO[modo].includes(destino)) {
          return { invalido: `Categoria "${destino}" não existe no destino; use ${CATEGORIAS_DESTINO[modo].join(", ")}.` };
        } else {
          categorias[chave] = destino;
        }
      }
      const novos: ParametrosPreco = {
        convencao_decimal: pedido.convencao_decimal !== undefined ? pedido.convencao_decimal : atuais.convencao_decimal,
        moeda: pedido.moeda !== undefined ? pedido.moeda : atuais.moeda,
        fornecedor_id: pedido.fornecedor_id !== undefined ? pedido.fornecedor_id : atuais.fornecedor_id,
        vigente_desde: pedido.vigente_desde !== undefined ? pedido.vigente_desde : atuais.vigente_desde,
        categorias,
      };
      if (novos.convencao_decimal !== atuais.convencao_decimal) await tx.limparConferencias(id);
      await tx.definirParametros(id, { ...novos });
      return { lote: await this.montar(tx, { ...lote, parametros: { ...novos } }) };
    });
  }

  editarLinha(ator: Ator, empresa: string | undefined, id: string, numero: number, pedido: PedidoDeLinha) {
    return this.transacao(ator, empresa, async (tx): Promise<ResultadoEdicao> => {
      const lote = await this.loteEditavel(tx, id);
      const linhas = await tx.linhas(id);
      const atual = linhas.find((linha) => linha.numero === numero);
      if (!atual) throw new ErroAcesso(404, "Linha não encontrada no lote.");
      const decisoes: DecisoesPreco = lerDecisoes(atual.decisoes);
      const mudanca: MudancaDaLinha = {};
      const editada: LinhaDoLote = { ...atual };
      if (pedido.valores) {
        editada.edicoes = { ...atual.edicoes, ...pedido.valores };
        mudanca.edicoes = editada.edicoes;
        decisoes.conferido = false;
        mudanca.acao = editada.acao = null;
        mudanca.alvo = null;
      }
      if (pedido.excluida !== undefined) mudanca.excluida = editada.excluida = pedido.excluida;
      if (pedido.conferido !== undefined) decisoes.conferido = pedido.conferido;
      if (pedido.insumo !== undefined) decisoes.insumo = pedido.insumo;
      if (pedido.fornecedor_id !== undefined) decisoes.fornecedor_id = pedido.fornecedor_id;
      if (pedido.justificativa !== undefined) decisoes.justificativa = pedido.justificativa?.trim() || null;
      editada.decisoes = { ...decisoes };
      if (pedido.acao !== undefined) {
        mudanca.acao = editada.acao = pedido.acao;
        mudanca.alvo = null;
        if (pedido.acao !== null) {
          const [avaliado] = avaliarPrecos([{ ...editada, excluida: false }], await this.contexto(tx, lote, linhas));
          if (!avaliado.conflito || !avaliado.existente) {
            return { invalido: `${prefixo(numero)} manter ou substituir só vale para preço já cadastrado com valor diferente na mesma vigência.` };
          }
          mudanca.alvo = { id: avaliado.existente.id, versao: avaliado.existente.versao };
        }
      }
      mudanca.decisoes = editada.decisoes;
      await tx.editarLinha(id, numero, mudanca);
      return { lote: await this.montar(tx, lote) };
    });
  }

  /**
   * Revalida o lote inteiro contra o catálogo e os preços atuais e grava numa transação. Linha pendente, parâmetro
   * faltando ou preço alterado depois da revisão volta como pendência e nada é gravado. Confirmar de novo devolve o
   * mesmo resultado.
   */
  confirmar(ator: Ator, empresa: string | undefined, id: string) {
    return this.transacao(ator, empresa, async (tx, sessao): Promise<ResultadoConfirmacao> => {
      const lote = await this.loteOu404(tx, id, true);
      if (lote.estado === "confirmado") return { lote: await this.montar(tx, lote) };
      await tx.bloquearConfirmacoes(lote.tipo);
      const modo = modoDoTipo(lote.tipo)!;
      const parametros = lerParametros(lote.parametros);
      const linhas = await tx.linhas(id);
      const avaliados = avaliarPrecos(linhas, await this.contexto(tx, lote, linhas));
      const pendencias: PendenciaDePreco[] = [
        ...pendenciasDoLote(parametros).map(({ campo, mensagem }) => ({ numero: null, campo, mensagem })),
        ...avaliados.flatMap(pendenciasDaLinha),
      ];
      if (pendencias.length) return { pendencias };

      await tx.pontoDeRetorno();
      const resultado: ResultadoDoLote = { criados: 0, atualizados: 0, ignorados: 0, excluidas: 0 };
      const marcadas: { numero: number; resultado: string; entidade_id: string | null }[] = [];
      const conflitos: PendenciaDePreco[] = [];
      const novosInsumos = new Map<string, string>();
      const campos = CAMPOS_PRECO[modo].map(({ campo }) => campo);
      for (const avaliado of avaliados) {
        const { linha, valores, insumo, fornecedor, existente, conflito, decisoes } = avaliado;
        const marcar = (situacao: keyof ResultadoDoLote, rotulo: string, entidade: string | null) => {
          resultado[situacao] += 1;
          marcadas.push({ numero: linha.numero, resultado: rotulo, entidade_id: entidade });
        };
        const conflitar = (campo: string | null, mensagem: string) =>
          conflitos.push({ numero: linha.numero, campo, mensagem: `${prefixo(linha.numero)} ${mensagem}` });
        if (linha.excluida) {
          marcar("excluidas", "excluida", null);
          continue;
        }
        const origem: OrigemDoPreco = {
          importacao_lote_id: id, nome_arquivo: lote.nome_arquivo, aba: lote.aba, linha: linha.numero,
          original: Object.fromEntries(campos.map((campo) => [campo, textoOriginal(linha.celulas[campo])])),
          editados: campos.filter((campo) => Object.hasOwn(linha.edicoes, campo)),
        };
        if (modo === "referencia") {
          const criado = await tx.criarReferencia(lote, valores, origem, sessao.usuarioId);
          if (criado) marcar("criados", "criado", criado);
          else conflitar(null, "a linha já foi gravada por outra confirmação; recarregue o lote.");
          continue;
        }
        if (existente && (!conflito || linha.acao === "manter")) {
          marcar("ignorados", "ignorado", existente.id);
        } else if (existente) {
          if (await tx.substituirPreco(existente, valores, decisoes.justificativa!, origem, sessao.usuarioId)) {
            marcar("atualizados", "atualizado", existente.id);
          } else {
            conflitar("preco_unitario", "o preço cadastrado mudou durante a confirmação; revise a linha.");
          }
        } else {
          let insumoId = insumo === "novo" ? novosInsumos.get(valores.codigo_insumo ?? "") : insumo!.id;
          if (insumo === "novo" && insumoId === undefined) {
            insumoId = await tx.criarInsumo(valores, origem, sessao.usuarioId);
            if (insumoId && valores.codigo_insumo) novosInsumos.set(valores.codigo_insumo, insumoId);
          }
          if (!insumoId) {
            conflitar("codigo_insumo", "o código do insumo foi cadastrado por outra pessoa durante a confirmação; revise a linha.");
            continue;
          }
          const criado = await tx.criarPrecoFornecedor(insumoId, fornecedor!.id, valores, origem, sessao.usuarioId);
          if (criado) marcar("criados", "criado", criado);
          else conflitar("vigente_desde", "um preço com a mesma vigência foi cadastrado por outra pessoa durante a confirmação; revise a linha.");
        }
      }
      if (conflitos.length) {
        await tx.desfazerAtePonto();
        return { pendencias: conflitos };
      }
      await tx.concluirLote(id, sessao.usuarioId, resultado, marcadas);
      return { lote: await this.montar(tx, { ...(await tx.lote(lote.tipo, id))!, tipo: lote.tipo }) };
    });
  }

  private async loteOu404(tx: ImportacaoPrecosTransacao, id: string, bloquear = false) {
    for (const modo of MODOS_PRECO) {
      const lote = await tx.lote(TIPO_DO_MODO[modo], id, bloquear);
      if (lote) return { ...lote, tipo: TIPO_DO_MODO[modo] };
    }
    throw new ErroAcesso(404, "Importação não encontrada.");
  }

  private async loteEditavel(tx: ImportacaoPrecosTransacao, id: string) {
    const lote = await this.loteOu404(tx, id, true);
    if (lote.estado === "confirmado") throw new ErroAcesso(409, "O lote já foi confirmado e não pode mais ser editado.");
    return lote;
  }

  private async contexto(tx: ImportacaoPrecosTransacao, lote: LoteGuardado & { tipo: string }, linhas: LinhaDoLote[]): Promise<ContextoPreco> {
    const modo = modoDoTipo(lote.tipo)!;
    const parametros = lerParametros(lote.parametros);
    if (modo === "referencia") return { modo, parametros, insumos: [], fornecedores: [], vigencias: [] };
    const codigos = new Set<string>();
    const ids = new Set<string>();
    for (const linha of linhas) {
      const codigo = interpretarPreco(linha, modo, parametros).valores.codigo_insumo;
      if (codigo) codigos.add(codigo);
      const escolhido = lerDecisoes(linha.decisoes).insumo;
      if (escolhido && escolhido !== "novo") ids.add(escolhido);
    }
    return { modo, parametros, ...(await tx.contexto([...codigos], [...ids])) };
  }

  private async montar(tx: ImportacaoPrecosTransacao, lote: LoteGuardado & { tipo: string }) {
    const modo = modoDoTipo(lote.tipo)!;
    const confirmado = lote.estado === "confirmado";
    const linhas = await tx.linhas(lote.id);
    const contexto = await this.contexto(tx, lote, linhas);
    const avaliados = avaliarPrecos(linhas, contexto);
    const respostas = avaliados.map((avaliado) => linhaDaResposta(modo, avaliado, confirmado));
    const parametros = contexto.parametros;
    const categorias = new Map<string, { chave: string; valor: string | null; linhas: number }>();
    for (const { linha, valores, insumo } of avaliados) {
      if (linha.excluida || (modo === "fornecedor" && insumo !== "novo")) continue;
      const chave = chaveDaCategoria(valores.categoria_planilha);
      const atual = categorias.get(chave) ?? { chave, valor: valores.categoria_planilha, linhas: 0 };
      atual.linhas += 1;
      categorias.set(chave, atual);
    }
    return {
      ...lote, modo, parametros,
      pendencias_do_lote: confirmado ? [] : pendenciasDoLote(parametros),
      categorias_destino: CATEGORIAS_DESTINO[modo],
      categorias: [...categorias.values()].sort((a, b) => a.chave.localeCompare(b.chave)).map((categoria) => ({
        ...categoria, sugestao: sugerirCategoria(modo, categoria.chave),
        destino: Object.hasOwn(parametros.categorias, categoria.chave) ? parametros.categorias[categoria.chave] : null,
      })),
      fornecedores: modo === "fornecedor" ? contexto.fornecedores.map(({ id, razao_social, cnpj }: FornecedorDoCadastro) => ({ id, razao_social, cnpj })) : [],
      contagens: contar(respostas),
      linhas: respostas,
    };
  }
}

function pendenciasDaLinha(avaliado: PrecoAvaliado): PendenciaDePreco[] {
  const { linha, mensagens, status, pendente, conferir, decisoes, conflito, existente } = avaliado;
  const numero = linha.numero;
  if (status === "erro") return mensagens.filter((m) => m.nivel === "erro").map(({ campo, mensagem }) => ({ numero, campo, mensagem }));
  if (conferir && !decisoes.conferido) {
    return [{ numero, campo: "preco_unitario", mensagem: `${prefixo(numero)} confira o valor (zero ou ambíguo) e marque como conferido.` }];
  }
  if (pendente && conflito) {
    return [{ numero, campo: "preco_unitario", mensagem: `${prefixo(numero)} já existe outro preço para a mesma vigência: mantenha o atual ou substitua com justificativa.` }];
  }
  if (conflito && existente && linha.acao === "substituir" && (linha.alvo?.id !== existente.id || linha.alvo.versao !== existente.versao)) {
    return [{ numero, campo: "preco_unitario", mensagem: `${prefixo(numero)} o preço cadastrado mudou depois da revisão; escolha de novo se quer substituir.` }];
  }
  return [];
}
