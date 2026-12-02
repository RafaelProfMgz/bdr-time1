import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import type {
  ImportacaoFornecedoresRepositorio, ImportacaoFornecedoresTransacao,
} from "../application/importacao-fornecedores.service";
import type { OrigemDaLinha } from "../application/importacao/lotes";
import type { SessaoEmpresa } from "../application/precos.service";
import type { CampoFornecedor, FornecedorDaPlanilha, FornecedorExistente } from "../domain/importacao-fornecedores";
import { LotesTx } from "./importacao/lotes-postgres";
import { naEmpresa } from "./transacao-empresa";

const COLUNAS: CampoFornecedor[] = ["razao_social", "nome_fantasia", "cnpj", "contato", "email", "telefone", "cidade", "uf", "ativo"];

@Injectable()
export class ImportacaoFornecedoresPostgres implements ImportacaoFornecedoresRepositorio {
  constructor(private readonly acesso: AcessoPostgres, private readonly empresas: EmpresaService) {}

  transacao<T>(ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: ImportacaoFornecedoresTransacao, sessao: SessaoEmpresa) => Promise<T>) {
    return naEmpresa(this.acesso, this.empresas, ator, empresa, permissao, (client, vinculo) =>
      executar(new ImportacaoFornecedoresTx(client, vinculo.id), { usuarioId: ator.usuario.id, permissoes: vinculo.permissoes }));
  }
}

export class ImportacaoFornecedoresTx extends LotesTx implements ImportacaoFornecedoresTransacao {
  constructor(client: PoolClient, empresa: string) {
    super(client, empresa);
  }

  async fornecedores() {
    const { rows } = await this.client.query<FornecedorExistente>(`
      SELECT id, razao_social, nome_fantasia, cnpj, contato, email, telefone, cidade, uf, ativo, atualizado_em::text AS versao
      FROM fornecedor WHERE empresa_id = $1 ORDER BY razao_social, id
    `, [this.empresa]);
    return rows;
  }

  async criarFornecedor(valores: FornecedorDaPlanilha, origem: OrigemDaLinha, usuarioId: string) {
    const colunas = COLUNAS.filter((coluna) => coluna !== "ativo" || valores.ativo !== null);
    const { rows: [criado] } = await this.client.query<{ id: string }>(`
      INSERT INTO fornecedor (empresa_id, ${colunas.join(", ")})
      VALUES ($1, ${colunas.map((_, i) => `$${i + 2}`).join(", ")})
      ON CONFLICT (empresa_id, cnpj) WHERE cnpj IS NOT NULL DO NOTHING
      RETURNING id
    `, [this.empresa, ...colunas.map((coluna) => valores[coluna])]);
    if (!criado) return undefined;
    const depois = Object.fromEntries(COLUNAS.filter((coluna) => valores[coluna] !== null).map((coluna) => [coluna, valores[coluna]]));
    await this.auditar("criar", criado.id, usuarioId, null, { ...depois, origem });
    return criado.id;
  }

  async atualizarFornecedor(existente: FornecedorExistente, campos: CampoFornecedor[], valores: FornecedorDaPlanilha,
    origem: OrigemDaLinha, usuarioId: string) {
    const { rows: [atualizado] } = await this.client.query(`
      UPDATE fornecedor SET ${campos.map((campo, i) => `${campo} = $${i + 4}`).join(", ")}, atualizado_em = now()
      WHERE empresa_id = $1 AND id = $2 AND atualizado_em = $3::timestamptz
      RETURNING id
    `, [this.empresa, existente.id, existente.versao, ...campos.map((campo) => valores[campo])]);
    if (!atualizado) return false;
    const antes = Object.fromEntries(campos.map((campo) => [campo, existente[campo]]));
    const depois = Object.fromEntries(campos.map((campo) => [campo, valores[campo]]));
    await this.auditar("alterar", existente.id, usuarioId, antes, { ...depois, origem });
    return true;
  }

  private async auditar(acao: "criar" | "alterar", id: string, usuarioId: string, antes: object | null, depois: object) {
    await this.client.query(`
      INSERT INTO log_auditoria (empresa_id, usuario_id, acao, entidade, entidade_id, dados_antes, dados_depois)
      VALUES ($1, $2, $3, 'fornecedor', $4, $5::jsonb, $6::jsonb)
    `, [this.empresa, usuarioId, acao, id, antes && JSON.stringify(antes), JSON.stringify(depois)]);
  }
}
