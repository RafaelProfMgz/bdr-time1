import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { cnpjValido, digitosDoCnpj, type NovoFornecedor } from "../domain/fornecedor";
import type { SessaoEmpresa } from "./precos.service";

export interface FornecedoresTransacao {
  listar(): Promise<object[]>;
  detalhar(id: string, comPrecos: boolean): Promise<object | undefined>;
  criar(novo: NovoFornecedor, cnpj: string | null, usuarioId: string): Promise<object | undefined>;
}

export interface FornecedoresRepositorio {
  transacao<T>(
    ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: FornecedoresTransacao, sessao: SessaoEmpresa) => Promise<T>,
  ): Promise<T>;
}

export type ResultadoCadastro = { fornecedor: object } | { invalido: string };

export class FornecedoresService {
  constructor(private readonly repositorio: FornecedoresRepositorio) {}

  listar(ator: Ator, empresa: string | undefined) {
    return this.repositorio.transacao(ator, empresa, "fornecedor:ver", (tx) => tx.listar());
  }

  detalhar(ator: Ator, empresa: string | undefined, id: string) {
    return this.repositorio.transacao(ator, empresa, "fornecedor:ver", async (tx, sessao) => {
      const fornecedor = await tx.detalhar(id, sessao.permissoes.includes("preco:ver"));
      if (!fornecedor) throw new ErroAcesso(404, "Fornecedor não encontrado.");
      return fornecedor;
    });
  }

  criar(ator: Ator, empresa: string | undefined, novo: NovoFornecedor): Promise<ResultadoCadastro> {
    return this.repositorio.transacao(ator, empresa, "fornecedor:gerenciar", async (tx, sessao) => {
      const cnpj = digitosDoCnpj(novo.cnpj);
      if (cnpj !== null && !cnpjValido(cnpj)) return { invalido: "CNPJ inválido: confira os dígitos." };
      const fornecedor = await tx.criar(novo, cnpj, sessao.usuarioId);
      if (!fornecedor) throw new ErroAcesso(409, "Já existe um fornecedor com este CNPJ.");
      return { fornecedor };
    });
  }
}
