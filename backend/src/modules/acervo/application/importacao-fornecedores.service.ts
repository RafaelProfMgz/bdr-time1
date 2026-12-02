import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import {
  avaliarLinhas, CAMPOS_FORNECEDOR, TIPO_FORNECEDOR,
  type AcaoDuplicado, type CampoFornecedor, type FornecedorDaPlanilha, type FornecedorExistente, type LinhaAvaliada,
} from "../domain/importacao-fornecedores";
import { chaveDoLote, contar, linhasDoLote, prefixo, sha256, type LeituraDoLote } from "../domain/importacao/lote";
import { errosDoMapeamento, sugerirMapeamento, type Mapeamento } from "../domain/importacao/mapeamento";
import type { CelulaLida, OpcoesLeitura } from "../domain/importacao/planilha";
import type {
  ArquivoDaImportacao, LeitorDePlanilha, LoteGuardado, LotesTransacao, MudancaDaLinha, NovoLote, OrigemDaLinha, Pendencia,
  ResultadoDoLote,
} from "./importacao/lotes";
import type { SessaoEmpresa } from "./precos.service";

export const PERMISSAO_IMPORTAR_FORNECEDORES = "fornecedor:gerenciar";
const AMOSTRA = 10;

export interface ImportacaoFornecedoresTransacao extends LotesTransacao {
  fornecedores(): Promise<FornecedorExistente[]>;
  criarFornecedor(valores: FornecedorDaPlanilha, origem: OrigemDaLinha, usuarioId: string): Promise<string | undefined>;
  atualizarFornecedor(existente: FornecedorExistente, campos: CampoFornecedor[], valores: FornecedorDaPlanilha,
    origem: OrigemDaLinha, usuarioId: string): Promise<boolean>;
}

export interface ImportacaoFornecedoresRepositorio {
  transacao<T>(
    ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: ImportacaoFornecedoresTransacao, sessao: SessaoEmpresa) => Promise<T>,
  ): Promise<T>;
}

export type ResultadoCriacao =
  | { lote: object; criado: boolean }
  | { mapeamentoInvalido: { campo: string; mensagem: string }[] };
export type ResultadoEdicao = { lote: object } | { invalido: string };
export type ResultadoConfirmacao = { lote: object } | { pendencias: Pendencia[] };

const semVersao = ({ id, razao_social, nome_fantasia, cnpj, contato, email, telefone, cidade, uf, ativo }: FornecedorExistente) =>
  ({ id, razao_social, nome_fantasia, cnpj, contato, email, telefone, cidade, uf, ativo });

const textoOriginal = (celula: CelulaLida | null | undefined) => celula ? celula.texto : null;

function linhaDaResposta(avaliada: LinhaAvaliada, confirmado: boolean) {
  const { linha, valores, mensagens, status, pendente, existente, alteracoes } = avaliada;
  return {
    numero: linha.numero,
    status,
    pendente: confirmado ? false : pendente,
    excluida: linha.excluida,
    acao: linha.acao,
    original: Object.fromEntries(CAMPOS_FORNECEDOR.map(({ campo }) => [campo, textoOriginal(linha.celulas[campo])])),
    valores,
    editados: CAMPOS_FORNECEDOR.map(({ campo }) => campo).filter((campo) => Object.hasOwn(linha.edicoes, campo)),
    mensagens,
    existente: existente && semVersao(existente),
    alteracoes,
    resultado: linha.resultado,
    fornecedor_id: linha.entidade_id,
  };
}

/** Importação de fornecedores por planilha: leitura, lote em revisão, edição das linhas e confirmação. */
export class ImportacaoFornecedoresService {
  constructor(private readonly repositorio: ImportacaoFornecedoresRepositorio, private readonly ler: LeitorDePlanilha) {}

  /** Abas, cabeçalho, amostra e mapeamento sugerido. Nada é guardado. */
  async lerArquivo(ator: Ator, empresa: string | undefined, arquivo: ArquivoDaImportacao, opcoes: OpcoesLeitura) {
    await this.repositorio.transacao(ator, empresa, PERMISSAO_IMPORTAR_FORNECEDORES, async () => undefined);
    const tabela = await this.ler(arquivo.nome, arquivo.conteudo, opcoes);
    return {
      formato: tabela.formato, abas: tabela.abas, aba: tabela.aba, separador: tabela.separador,
      linha_cabecalho: tabela.linha_cabecalho,
      cabecalhos: tabela.cabecalhos.map((nome, coluna) => ({ coluna, nome })),
      amostra: tabela.linhas.slice(0, AMOSTRA).map(({ numero, celulas }) => ({ numero, celulas: celulas.map(textoOriginal) })),
      total_linhas: tabela.linhas.length,
      mapeamento: sugerirMapeamento(tabela.cabecalhos, CAMPOS_FORNECEDOR),
      campos: CAMPOS_FORNECEDOR.map(({ campo, rotulo, obrigatorio }) => ({ campo, rotulo, obrigatorio })),
      alertas: tabela.alertas,
    };
  }

  /** Cria o lote em revisão; o mesmo arquivo com a mesma leitura e o mesmo mapeamento devolve o lote que já existe. */
  async criar(
    ator: Ator, empresa: string | undefined, arquivo: ArquivoDaImportacao, opcoes: OpcoesLeitura, enviado?: Mapeamento,
  ): Promise<ResultadoCriacao> {
    await this.repositorio.transacao(ator, empresa, PERMISSAO_IMPORTAR_FORNECEDORES, async () => undefined);
    const tabela = await this.ler(arquivo.nome, arquivo.conteudo, opcoes);
    const mapeamento = enviado ?? sugerirMapeamento(tabela.cabecalhos, CAMPOS_FORNECEDOR);
    const invalidos = errosDoMapeamento(mapeamento, CAMPOS_FORNECEDOR, tabela.cabecalhos.length);
    if (invalidos.length) return { mapeamentoInvalido: invalidos };
    const leitura: LeituraDoLote = {
      formato: tabela.formato, aba: tabela.aba, linha_cabecalho: tabela.linha_cabecalho, separador: tabela.separador,
    };
    const hash = sha256(arquivo.conteudo);
    const novo: NovoLote = {
      ...leitura, tipo: TIPO_FORNECEDOR, chave: chaveDoLote(TIPO_FORNECEDOR, hash, leitura, mapeamento, CAMPOS_FORNECEDOR),
      nome_arquivo: arquivo.nome.slice(0, 255), arquivo: arquivo.conteudo, sha256: hash, cabecalhos: tabela.cabecalhos,
      mapeamento: Object.fromEntries(CAMPOS_FORNECEDOR.map(({ campo }) => [campo, mapeamento[campo] ?? null])),
      alertas: tabela.alertas, linhas: linhasDoLote(tabela, mapeamento),
    };
    return this.repositorio.transacao(ator, empresa, PERMISSAO_IMPORTAR_FORNECEDORES, async (tx, sessao) => {
      const { id, criado } = await tx.criarLote(novo, sessao.usuarioId);
      return { lote: await this.montar(tx, (await tx.lote(TIPO_FORNECEDOR, id))!), criado };
    });
  }

  detalhar(ator: Ator, empresa: string | undefined, id: string) {
    return this.repositorio.transacao(ator, empresa, PERMISSAO_IMPORTAR_FORNECEDORES, async (tx) =>
      this.montar(tx, await this.loteOu404(tx, id)));
  }

  editarLinha(ator: Ator, empresa: string | undefined, id: string, numero: number,
    pedido: { valores?: Partial<Record<CampoFornecedor, string | null>>; excluida?: boolean; acao?: AcaoDuplicado | null }) {
    return this.repositorio.transacao(ator, empresa, PERMISSAO_IMPORTAR_FORNECEDORES, async (tx): Promise<ResultadoEdicao> => {
      const lote = await this.loteOu404(tx, id, true);
      if (lote.estado === "confirmado") throw new ErroAcesso(409, "O lote já foi confirmado e não pode mais ser editado.");
      const linhas = await tx.linhas(id);
      const atual = linhas.find((linha) => linha.numero === numero);
      if (!atual) throw new ErroAcesso(404, "Linha não encontrada no lote.");
      const mudanca: MudancaDaLinha = {};
      const editada = { ...atual };
      if (pedido.valores) {
        editada.edicoes = { ...atual.edicoes, ...pedido.valores };
        mudanca.edicoes = editada.edicoes;
        mudanca.acao = null;
        mudanca.alvo = null;
        editada.acao = null;
      }
      if (pedido.excluida !== undefined) mudanca.excluida = editada.excluida = pedido.excluida;
      if (pedido.acao !== undefined) {
        mudanca.acao = pedido.acao;
        mudanca.alvo = null;
        if (pedido.acao !== null) {
          const avaliada = avaliarLinhas(linhas.map((linha) => linha.numero === numero ? { ...editada, excluida: false } : linha),
            await tx.fornecedores()).find((linha) => linha.linha.numero === numero)!;
          if (!avaliada.existente) {
            return { invalido: `${prefixo(numero)} só uma linha com CNPJ já cadastrado pode ignorar ou atualizar; para tirar a linha da importação, exclua a linha.` };
          }
          if (pedido.acao === "atualizar") mudanca.alvo = { id: avaliada.existente.id, versao: avaliada.existente.versao };
        }
      }
      await tx.editarLinha(id, numero, mudanca);
      return { lote: await this.montar(tx, lote) };
    });
  }

  /**
   * Revalida o lote inteiro contra o cadastro atual e grava numa transação. Linha com erro, duplicado sem escolha ou
   * cadastro alterado depois da revisão volta como pendência e nada é gravado. Confirmar de novo devolve o mesmo resultado.
   */
  confirmar(ator: Ator, empresa: string | undefined, id: string) {
    return this.repositorio.transacao(ator, empresa, PERMISSAO_IMPORTAR_FORNECEDORES,
      async (tx, sessao): Promise<ResultadoConfirmacao> => {
        const lote = await this.loteOu404(tx, id, true);
        if (lote.estado === "confirmado") return { lote: await this.montar(tx, lote) };
        await tx.bloquearConfirmacoes(TIPO_FORNECEDOR);
        const avaliadas = avaliarLinhas(await tx.linhas(id), await tx.fornecedores());
        const pendencias = avaliadas.flatMap(pendenciasDaLinha);
        if (pendencias.length) return { pendencias };

        await tx.pontoDeRetorno();
        const resultado: ResultadoDoLote = { criados: 0, atualizados: 0, ignorados: 0, excluidas: 0 };
        const marcadas: { numero: number; resultado: string; entidade_id: string | null }[] = [];
        const conflitos: Pendencia[] = [];
        for (const { linha, valores, existente, alteracoes } of avaliadas) {
          const origem: OrigemDaLinha = { importacao_lote_id: id, nome_arquivo: lote.nome_arquivo, aba: lote.aba, linha: linha.numero };
          const marcar = (situacao: keyof ResultadoDoLote, rotulo: string, entidade: string | null) => {
            resultado[situacao] += 1;
            marcadas.push({ numero: linha.numero, resultado: rotulo, entidade_id: entidade });
          };
          if (linha.excluida) {
            marcar("excluidas", "excluida", null);
          } else if (existente && (linha.acao === "ignorar" || alteracoes.length === 0)) {
            marcar("ignorados", "ignorado", existente.id);
          } else if (existente) {
            if (await tx.atualizarFornecedor(existente, alteracoes, valores, origem, sessao.usuarioId)) {
              marcar("atualizados", "atualizado", existente.id);
            } else {
              conflitos.push({ numero: linha.numero, campo: null, mensagem: `${prefixo(linha.numero)} o cadastro de "${existente.razao_social}" mudou durante a confirmação; revise a linha.` });
            }
          } else {
            const criado = await tx.criarFornecedor(valores, origem, sessao.usuarioId);
            if (criado) {
              marcar("criados", "criado", criado);
            } else {
              conflitos.push({ numero: linha.numero, campo: "cnpj", mensagem: `${prefixo(linha.numero)} o CNPJ foi cadastrado por outra pessoa durante a confirmação; revise a linha.` });
            }
          }
        }
        if (conflitos.length) {
          await tx.desfazerAtePonto();
          return { pendencias: conflitos };
        }
        await tx.concluirLote(id, sessao.usuarioId, resultado, marcadas);
        return { lote: await this.montar(tx, (await tx.lote(TIPO_FORNECEDOR, id))!) };
      });
  }

  private async loteOu404(tx: ImportacaoFornecedoresTransacao, id: string, bloquear = false) {
    const lote = await tx.lote(TIPO_FORNECEDOR, id, bloquear);
    if (!lote) throw new ErroAcesso(404, "Importação não encontrada.");
    return lote;
  }

  private async montar(tx: ImportacaoFornecedoresTransacao, lote: LoteGuardado) {
    const confirmado = lote.estado === "confirmado";
    const avaliadas = avaliarLinhas(await tx.linhas(lote.id), confirmado ? [] : await tx.fornecedores());
    const linhas = avaliadas.map((avaliada) => linhaDaResposta(avaliada, confirmado));
    return { ...lote, tipo: TIPO_FORNECEDOR, contagens: contar(linhas), linhas };
  }
}

function pendenciasDaLinha({ linha, mensagens, status, pendente, existente }: LinhaAvaliada): Pendencia[] {
  if (status === "erro") return mensagens.filter((m) => m.nivel === "erro").map(({ campo, mensagem }) => ({ numero: linha.numero, campo, mensagem }));
  if (pendente && existente) {
    return [{ numero: linha.numero, campo: "cnpj", mensagem: `${prefixo(linha.numero)} o CNPJ já está cadastrado em "${existente.razao_social}": escolha ignorar a linha ou atualizar o cadastro.` }];
  }
  if (existente && linha.acao === "atualizar" && (linha.alvo?.id !== existente.id || linha.alvo.versao !== existente.versao)) {
    return [{ numero: linha.numero, campo: null, mensagem: `${prefixo(linha.numero)} o cadastro de "${existente.razao_social}" mudou depois da revisão; escolha de novo se quer atualizar.` }];
  }
  return [];
}
