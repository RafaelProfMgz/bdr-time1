import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import {
  chaveDoArquivo, extensaoDoArquivo, idDaEntidade, nomeDoArquivo, semCopiaNoS3,
  EXPIRA_LEITURA_SEGUNDOS, type DocumentoRegistro, type Entidade, type NovoArquivo,
} from "../domain/arquivo";

export type Leitura<T> = { ok: true; valor: T } | { ok: false; detail: object[] };

/** `invalido`: 422 com a lista do Pydantic. */
export type Resposta<T> = { ok: T } | { invalido: object[] };

export interface DadosDoDocumento {
  obraId: string | null;
  nome: string;
  extensao: string | null;
  tamanho: number;
  disciplina: string | null;
  chave: string;
  sha256: string;
  contentType: string | null;
}

export interface ArquivosTransacao {
  entidadeExiste(entidade: Entidade, id: string): Promise<boolean>;
  documentoPorSha(sha256: string): Promise<DocumentoRegistro | undefined>;
  criarDocumento(dados: DadosDoDocumento): Promise<DocumentoRegistro>;
  vinculado(documentoId: string, entidade: Entidade, id: string): Promise<boolean>;
  vincular(documentoId: string, entidade: Entidade, id: string, usuarioId: string): Promise<void>;
  documento(id: string): Promise<DocumentoRegistro | undefined>;
  concluir(id: string): Promise<DocumentoRegistro>;
  listar(entidade: Entidade, id: string): Promise<DocumentoRegistro[]>;
}

export interface SessaoArquivos {
  empresaId: string;
  usuarioId: string;
}

export interface ArquivosRepositorio {
  transacao<T>(
    ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: ArquivosTransacao, sessao: SessaoArquivos) => Promise<T>,
  ): Promise<T>;
}

export interface Armazenamento {
  urlDeEnvio(chave: string, contentType: string | null): Promise<string>;
  urlDeLeitura(chave: string, expiraEmSegundos: number): Promise<string>;
  /** Tamanho do objeto no bucket; `null` quando ele não existe. Qualquer outra falha é lançada. */
  tamanho(chave: string): Promise<number | null>;
}

export interface ArquivoCriado {
  arquivo: DocumentoRegistro;
  upload_url: string | null;
  ja_existia: boolean;
}

export interface UrlDeLeitura {
  url: string;
  expira_em_segundos: number;
}

const VER = "projeto:ver";
const IMPORTAR = "projeto:importar";
const concluido = (documento: DocumentoRegistro) => documento.status === "concluido";

export class ArquivosService {
  constructor(private readonly repositorio: ArquivosRepositorio, private readonly armazenamento: Armazenamento) {}

  async registrar(ator: Ator, empresa: string | undefined, ler: () => Leitura<NovoArquivo>): Promise<Resposta<ArquivoCriado>> {
    const resultado = await this.repositorio.transacao(ator, empresa, IMPORTAR, async (tx, sessao): Promise<Resposta<{
      documento: DocumentoRegistro; jaExistia: boolean;
    }>> => {
      const lido = ler();
      if (!lido.ok) return { invalido: lido.detail };
      const novo = lido.valor;
      const entidadeId = idDaEntidade(novo.entidade, novo.entidade_id);
      if (entidadeId === undefined || !(await tx.entidadeExiste(novo.entidade, entidadeId))) {
        throw new ErroAcesso(404, "Registro não encontrado para vincular o arquivo.");
      }
      let documento = await tx.documentoPorSha(novo.sha256);
      const jaExistia = documento !== undefined;
      if (!documento) {
        const nome = nomeDoArquivo(novo.nome_arquivo);
        const extensao = extensaoDoArquivo(nome);
        documento = await tx.criarDocumento({
          obraId: novo.entidade === "obra" ? entidadeId : null,
          nome, extensao,
          tamanho: novo.tamanho_bytes,
          disciplina: novo.disciplina || null,
          chave: chaveDoArquivo(sessao.empresaId, novo.sha256, extensao),
          sha256: novo.sha256,
          contentType: novo.content_type || null,
        });
      }
      if (!(await tx.vinculado(documento.id, novo.entidade, entidadeId))) {
        await tx.vincular(documento.id, novo.entidade, entidadeId, sessao.usuarioId);
      }
      return { ok: { documento, jaExistia } };
    });
    if ("invalido" in resultado) return resultado;
    const { documento, jaExistia } = resultado.ok;
    const upload_url = concluido(documento) ? null : await this.armazenamento.urlDeEnvio(documento.s3_key, documento.content_type);
    return { ok: { arquivo: documento, upload_url, ja_existia: jaExistia } };
  }

  confirmar(ator: Ator, empresa: string | undefined, ler: () => Leitura<string>): Promise<Resposta<DocumentoRegistro>> {
    return this.repositorio.transacao(ator, empresa, IMPORTAR, async (tx): Promise<Resposta<DocumentoRegistro>> => {
      const lido = ler();
      if (!lido.ok) return { invalido: lido.detail };
      let documento = await this.documento(tx, lido.valor);
      if (!concluido(documento)) {
        const tamanho = await this.armazenamento.tamanho(documento.s3_key);
        const declarado = BigInt(documento.tamanho_bytes ?? 0);
        if (tamanho === null || (declarado !== 0n && BigInt(tamanho) !== declarado)) {
          throw new ErroAcesso(409, "O envio do arquivo ainda não terminou.");
        }
        documento = await tx.concluir(documento.id);
      }
      return { ok: documento };
    });
  }

  listar(
    ator: Ator, empresa: string | undefined, ler: () => Leitura<{ entidade: Entidade; entidade_id: string }>,
  ): Promise<Resposta<DocumentoRegistro[]>> {
    return this.repositorio.transacao(ator, empresa, VER, async (tx): Promise<Resposta<DocumentoRegistro[]>> => {
      const lido = ler();
      if (!lido.ok) return { invalido: lido.detail };
      const { entidade, entidade_id } = lido.valor;
      const id = idDaEntidade(entidade, entidade_id);
      if (id === undefined || !(await tx.entidadeExiste(entidade, id))) throw new ErroAcesso(404, "Registro não encontrado.");
      return { ok: await tx.listar(entidade, id) };
    });
  }

  async urlDeLeitura(ator: Ator, empresa: string | undefined, ler: () => Leitura<string>): Promise<Resposta<UrlDeLeitura>> {
    const resultado = await this.repositorio.transacao(ator, empresa, VER, async (tx): Promise<Resposta<string>> => {
      const lido = ler();
      if (!lido.ok) return { invalido: lido.detail };
      const documento = await this.documento(tx, lido.valor);
      if (!concluido(documento) || semCopiaNoS3(documento.s3_key)) {
        throw new ErroAcesso(409, "Arquivo sem cópia disponível para abrir.");
      }
      return { ok: documento.s3_key };
    });
    if ("invalido" in resultado) return resultado;
    const url = await this.armazenamento.urlDeLeitura(resultado.ok, EXPIRA_LEITURA_SEGUNDOS);
    return { ok: { url, expira_em_segundos: EXPIRA_LEITURA_SEGUNDOS } };
  }

  private async documento(tx: ArquivosTransacao, id: string) {
    const documento = await tx.documento(id);
    if (!documento) throw new ErroAcesso(404, "Arquivo não encontrado.");
    return documento;
  }
}
