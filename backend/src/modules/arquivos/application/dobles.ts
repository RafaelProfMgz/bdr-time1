import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import type { DocumentoRegistro, Entidade } from "../domain/arquivo";
import type {
  Armazenamento, ArquivosRepositorio, ArquivosTransacao, DadosDoDocumento, SessaoArquivos,
} from "./arquivos.service";

export const ATOR = {
  uid: "uid-1",
  usuario: { id: "99999999-9999-4999-8999-999999999999", email: "a@example.test", nome: "A" },
  origem: { ip: "127.0.0.1" },
} as unknown as Ator;

interface Documento extends DocumentoRegistro {
  empresa: string;
  sha256: string;
}

/** Banco em memória com o isolamento por empresa e a semântica do SQL de `ArquivosPostgres`. */
export class BancoFalso implements ArquivosRepositorio {
  readonly entidades = new Map<string, Set<string>>();
  readonly documentos: Documento[] = [];
  readonly vinculos: { empresa: string; documento: string; entidade: Entidade; id: string; usuario: string }[] = [];
  readonly obrasDosDocumentos = new Map<string, string>();
  permissoes: Record<string, string[]> = {};
  private proximo = 1;

  constructor(readonly relogio: () => string = () => "2026-11-30T12:00:00Z") {}

  entidade(empresa: string, entidade: Entidade, id: string) {
    const chave = `${empresa}/${entidade}`;
    this.entidades.set(chave, (this.entidades.get(chave) ?? new Set()).add(id));
  }

  documento(empresa: string, extras: Partial<Documento> = {}): Documento {
    const documento: Documento = {
      empresa, id: String(this.proximo++), nome_arquivo: "a.pdf", extensao: "pdf", tamanho_bytes: "10", disciplina: null,
      status: "concluido", criado_em: this.relogio(), s3_key: `empresas/${empresa}/arquivos/x`, content_type: null,
      sha256: `${this.proximo}`.padStart(64, "0"), ...extras,
    };
    this.documentos.push(documento);
    return documento;
  }

  async transacao<T>(
    _ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: ArquivosTransacao, sessao: SessaoArquivos) => Promise<T>,
  ) {
    const id = empresa ?? Object.keys(this.permissoes)[0];
    if (!this.permissoes[id]) throw new ErroAcesso(403, "Você não tem acesso a esta empresa");
    if (!this.permissoes[id].includes(permissao)) throw new ErroAcesso(403, "Sem permissão");
    const copia = structuredClone({ d: this.documentos, v: this.vinculos });
    try {
      return await executar(new TxFalsa(this, id), { empresaId: id, usuarioId: ATOR.usuario.id });
    } catch (erro) {
      this.documentos.splice(0, this.documentos.length, ...copia.d);
      this.vinculos.splice(0, this.vinculos.length, ...copia.v);
      throw erro;
    }
  }
}

class TxFalsa implements ArquivosTransacao {
  constructor(private readonly banco: BancoFalso, private readonly empresa: string) {}

  private publico(documento: Documento): DocumentoRegistro {
    const { empresa, sha256, ...resto } = documento;
    void empresa; void sha256;
    return resto;
  }

  private meus() {
    return this.banco.documentos.filter(({ empresa }) => empresa === this.empresa);
  }

  async entidadeExiste(entidade: Entidade, id: string) {
    return this.banco.entidades.get(`${this.empresa}/${entidade}`)?.has(id) ?? false;
  }

  async documentoPorSha(sha256: string) {
    const achado = this.meus().find((d) => d.sha256 === sha256);
    return achado && this.publico(achado);
  }

  async criarDocumento(dados: DadosDoDocumento) {
    const documento = this.banco.documento(this.empresa, {
      nome_arquivo: dados.nome, extensao: dados.extensao, tamanho_bytes: String(dados.tamanho), disciplina: dados.disciplina,
      s3_key: dados.chave, sha256: dados.sha256, content_type: dados.contentType, status: "na_fila",
    });
    if (dados.obraId) this.banco.obrasDosDocumentos.set(documento.id, dados.obraId);
    return this.publico(documento);
  }

  async vinculado(documento: string, entidade: Entidade, id: string) {
    return this.banco.vinculos.some((v) => v.empresa === this.empresa && v.documento === documento && v.entidade === entidade && v.id === id);
  }

  async vincular(documento: string, entidade: Entidade, id: string, usuario: string) {
    this.banco.vinculos.push({ empresa: this.empresa, documento, entidade, id, usuario });
  }

  async documento(id: string) {
    const achado = this.meus().find((d) => d.id === id);
    return achado && this.publico(achado);
  }

  async concluir(id: string) {
    const achado = this.meus().find((d) => d.id === id)!;
    achado.status = "concluido";
    return this.publico(achado);
  }

  async listar(entidade: Entidade, id: string) {
    const vinculados = new Set(this.banco.vinculos
      .filter((v) => v.empresa === this.empresa && v.entidade === entidade && v.id === id).map((v) => v.documento));
    return this.meus()
      .filter((d) => vinculados.has(d.id) || (entidade === "obra" && this.banco.obrasDosDocumentos.get(d.id) === id))
      .sort((a, b) => b.criado_em.localeCompare(a.criado_em) || Number(b.id) - Number(a.id))
      .map((d) => this.publico(d));
  }
}

export class ArmazenamentoFalso implements Armazenamento {
  readonly objetos = new Map<string, number>();
  readonly chamadas: string[] = [];
  falha?: Error;

  async urlDeEnvio(chave: string, contentType: string | null) {
    return `https://s3.test/put/${chave}?ct=${contentType ?? ""}`;
  }

  async urlDeLeitura(chave: string, expira: number) {
    return `https://s3.test/get/${chave}?exp=${expira}`;
  }

  async tamanho(chave: string) {
    this.chamadas.push(chave);
    if (this.falha) throw this.falha;
    return this.objetos.get(chave) ?? null;
  }
}
