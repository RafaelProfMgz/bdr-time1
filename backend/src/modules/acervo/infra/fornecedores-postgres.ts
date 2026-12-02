import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import type { FornecedoresRepositorio, FornecedoresTransacao } from "../application/fornecedores.service";
import type { SessaoEmpresa } from "../application/precos.service";
import { dadosDoCadastro, type NovoFornecedor } from "../domain/fornecedor";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import { naEmpresa } from "./transacao-empresa";

const resumo = `f.id, f.razao_social, f.nome_fantasia, f.cnpj, f.cidade, f.uf, f.ativo,
  (SELECT count(DISTINCT pf.insumo_id)::int FROM insumo_fornecedor pf
    WHERE pf.empresa_id = f.empresa_id AND pf.fornecedor_id = f.id) AS n_insumos,
  (SELECT count(*)::int FROM documento_vinculo v
    WHERE v.empresa_id = f.empresa_id AND v.fornecedor_id = f.id) AS n_arquivos`;

@Injectable()
export class FornecedoresPostgres implements FornecedoresRepositorio {
  constructor(private readonly acesso: AcessoPostgres, private readonly empresas: EmpresaService) {}

  transacao<T>(ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: FornecedoresTransacao, sessao: SessaoEmpresa) => Promise<T>) {
    return naEmpresa(this.acesso, this.empresas, ator, empresa, permissao, (client, vinculo) =>
      executar(new FornecedoresTx(client, vinculo.id), { usuarioId: ator.usuario.id, permissoes: vinculo.permissoes }));
  }
}

export class FornecedoresTx implements FornecedoresTransacao {
  constructor(private readonly client: PoolClient, private readonly empresa: string) {}

  async listar() {
    const { rows } = await this.client.query(`
      SELECT ${resumo} FROM fornecedor f WHERE f.empresa_id = $1 ORDER BY f.razao_social, f.id
    `, [this.empresa]);
    return rows;
  }

  async detalhar(id: string, comPrecos: boolean) {
    const { rows: [fornecedor] } = await this.client.query<{
      id: string; razao_social: string; nome_fantasia: string | null; cnpj: string | null; cidade: string | null;
      uf: string | null; ativo: boolean; n_insumos: number; n_arquivos: number;
      contato: string | null; email: string | null; telefone: string | null;
    }>(`
      SELECT ${resumo}, f.contato, f.email, f.telefone
      FROM fornecedor f WHERE f.empresa_id = $1 AND f.id = $2
    `, [this.empresa, id]);
    if (!fornecedor) return undefined;
    const { contato, email, telefone, ...base } = fornecedor;
    const { rows: precos } = await this.client.query(`
      SELECT i.id AS insumo_id, i.codigo, i.descricao, i.unidade, pf.codigo_no_fornecedor,
             CASE WHEN $3 THEN pf.preco END AS preco, pf.vigente_desde::text AS vigente_desde
      FROM insumo_fornecedor pf JOIN insumo i ON i.id = pf.insumo_id AND i.empresa_id = pf.empresa_id
      WHERE pf.empresa_id = $1 AND pf.fornecedor_id = $2
      ORDER BY i.descricao, pf.vigente_desde DESC, pf.id
    `, [this.empresa, id, comPrecos]);
    return { ...base, contato, email, telefone, precos, pode_ver_precos: comPrecos };
  }

  async criar(novo: NovoFornecedor, cnpj: string | null, usuarioId: string) {
    const { rows: [criado] } = await this.client.query<{ id: string }>(`
      INSERT INTO fornecedor (empresa_id, razao_social, nome_fantasia, cnpj, contato, email, telefone, cidade, uf)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (empresa_id, cnpj) WHERE cnpj IS NOT NULL DO NOTHING
      RETURNING id, razao_social, nome_fantasia, cnpj, cidade, uf, ativo, 0 AS n_insumos, 0 AS n_arquivos
    `, [this.empresa, novo.razao_social, novo.nome_fantasia ?? null, cnpj, novo.contato ?? null,
      novo.email ?? null, novo.telefone ?? null, novo.cidade ?? null, novo.uf ?? null]);
    if (!criado) return undefined;
    await this.client.query(`
      INSERT INTO log_auditoria (empresa_id, usuario_id, acao, entidade, entidade_id, dados_depois)
      VALUES ($1, $2, 'criar', 'fornecedor', $3, $4::jsonb)
    `, [this.empresa, usuarioId, criado.id, JSON.stringify(dadosDoCadastro(novo, cnpj))]);
    return criado;
  }
}
