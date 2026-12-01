import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import type {
  ImportacaoPrecosRepositorio, ImportacaoPrecosTransacao, OrigemDoPreco,
} from "../application/importacao-precos.service";
import type { LoteGuardado } from "../application/importacao/lotes";
import type { SessaoEmpresa } from "../application/precos.service";
import type {
  FornecedorDoCadastro, InsumoDoCatalogo, ValoresDoPreco, VigenciaCadastrada,
} from "../domain/importacao-precos";
import { normalizarTexto } from "../domain/preco";
import { LotesTx } from "./importacao/lotes-postgres";
import { naEmpresa } from "./transacao-empresa";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class ImportacaoPrecosPostgres implements ImportacaoPrecosRepositorio {
  constructor(private readonly acesso: AcessoPostgres, private readonly empresas: EmpresaService) {}

  transacao<T>(ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: ImportacaoPrecosTransacao, sessao: SessaoEmpresa) => Promise<T>) {
    return naEmpresa(this.acesso, this.empresas, ator, empresa, permissao, (client, vinculo) =>
      executar(new ImportacaoPrecosTx(client, vinculo.id), { usuarioId: ator.usuario.id, permissoes: vinculo.permissoes }));
  }
}

export class ImportacaoPrecosTx extends LotesTx implements ImportacaoPrecosTransacao {
  constructor(client: PoolClient, empresa: string) {
    super(client, empresa);
  }

  async contexto(codigos: string[], insumoIds: string[]) {
    const { rows: insumos } = await this.client.query<InsumoDoCatalogo>(`
      SELECT id, codigo, descricao, unidade, categoria FROM insumo
      WHERE empresa_id = $1 AND (codigo = ANY($2::text[]) OR id = ANY($3::uuid[]))
    `, [this.empresa, codigos, insumoIds.filter((id) => UUID.test(id))]);
    const { rows: fornecedores } = await this.client.query<FornecedorDoCadastro>(
      "SELECT id, razao_social, cnpj FROM fornecedor WHERE empresa_id = $1 ORDER BY razao_social, id", [this.empresa]);
    const { rows: vigencias } = await this.client.query<VigenciaCadastrada>(`
      SELECT id, insumo_id, fornecedor_id, vigente_desde::text AS vigente_desde, preco::text AS preco, atualizado_em::text AS versao
      FROM insumo_fornecedor WHERE empresa_id = $1 AND insumo_id = ANY($2::uuid[])
    `, [this.empresa, insumos.map((insumo) => insumo.id)]);
    return { insumos, fornecedores, vigencias };
  }

  async limparConferencias(loteId: string) {
    await this.client.query("UPDATE importacao_linha SET decisoes = decisoes - 'conferido', atualizado_em = now() WHERE empresa_id = $1 AND lote_id = $2",
      [this.empresa, loteId]);
  }

  async criarReferencia(lote: LoteGuardado, valores: ValoresDoPreco, origem: OrigemDoPreco, usuarioId: string) {
    const { rows: [criado] } = await this.client.query<{ id: string }>(`
      INSERT INTO custo_insumo_referencia (empresa_id, categoria, centro_custo_codigo, descricao, descricao_normalizada, unidade,
        preco_unitario, quantidade, referencia, aba, linha, status, revisado_por, revisado_em, importacao_lote_id,
        criado_em, atualizado_em, indexado_em)
      VALUES ($1, $2, $3, $4, $5, $6, $7::numeric, $8::numeric, $9, $10, $11, 'aprovado', $12, now(), $13, now(), now(), now())
      ON CONFLICT (importacao_lote_id, linha) WHERE importacao_lote_id IS NOT NULL DO NOTHING
      RETURNING id::text AS id
    `, [this.empresa, valores.categoria, valores.centro_custo_codigo, valores.descricao, normalizarTexto(valores.descricao!),
      valores.unidade, valores.preco_unitario, valores.quantidade, valores.referencia, lote.aba ?? "", origem.linha, usuarioId, lote.id]);
    if (!criado) return undefined;
    await this.auditar("criar", "custo_insumo_referencia", criado.id, usuarioId, null, {
      revisao: "importar", status: "aprovado", descricao: valores.descricao, unidade: valores.unidade,
      preco_unitario: valores.preco_unitario, categoria: valores.categoria, centro_custo_codigo: valores.centro_custo_codigo,
      quantidade: valores.quantidade, referencia: valores.referencia, origem,
    });
    return criado.id;
  }

  async criarInsumo(valores: ValoresDoPreco, origem: OrigemDoPreco, usuarioId: string) {
    const { rows: [criado] } = await this.client.query<{ id: string }>(`
      INSERT INTO insumo (empresa_id, codigo, descricao, unidade, categoria) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (empresa_id, codigo) WHERE codigo IS NOT NULL DO NOTHING
      RETURNING id
    `, [this.empresa, valores.codigo_insumo, valores.descricao, valores.unidade, valores.categoria]);
    if (!criado) return undefined;
    await this.auditar("criar", "insumo", criado.id, usuarioId, null, {
      codigo: valores.codigo_insumo, descricao: valores.descricao, unidade: valores.unidade, categoria: valores.categoria, origem,
    });
    return criado.id;
  }

  async criarPrecoFornecedor(insumoId: string, fornecedorId: string, valores: ValoresDoPreco, origem: OrigemDoPreco, usuarioId: string) {
    const { rows: [criado] } = await this.client.query<{ id: string }>(`
      INSERT INTO insumo_fornecedor (empresa_id, insumo_id, fornecedor_id, codigo_no_fornecedor, preco, vigente_desde)
      VALUES ($1, $2, $3, $4, $5::numeric, $6::date)
      ON CONFLICT (insumo_id, fornecedor_id, vigente_desde) DO NOTHING
      RETURNING id
    `, [this.empresa, insumoId, fornecedorId, valores.codigo_no_fornecedor, valores.preco_unitario, valores.vigente_desde]);
    if (!criado) return undefined;
    await this.auditar("criar", "insumo_fornecedor", criado.id, usuarioId, null, {
      insumo_id: insumoId, fornecedor_id: fornecedorId, codigo_no_fornecedor: valores.codigo_no_fornecedor,
      preco: valores.preco_unitario, vigente_desde: valores.vigente_desde, origem,
    });
    return criado.id;
  }

  async substituirPreco(existente: VigenciaCadastrada, valores: ValoresDoPreco, justificativa: string, origem: OrigemDoPreco,
    usuarioId: string) {
    const { rows: [atualizado] } = await this.client.query(`
      UPDATE insumo_fornecedor SET preco = $4::numeric, atualizado_em = now()
      WHERE empresa_id = $1 AND id = $2 AND atualizado_em = $3::timestamptz
      RETURNING id
    `, [this.empresa, existente.id, existente.versao, valores.preco_unitario]);
    if (!atualizado) return false;
    await this.auditar("alterar", "insumo_fornecedor", existente.id, usuarioId, { preco: existente.preco }, {
      preco: valores.preco_unitario, justificativa, origem,
    });
    return true;
  }

  private async auditar(acao: "criar" | "alterar", entidade: string, id: string, usuarioId: string, antes: object | null, depois: object) {
    await this.client.query(`
      INSERT INTO log_auditoria (empresa_id, usuario_id, acao, entidade, entidade_id, dados_antes, dados_depois)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)
    `, [this.empresa, usuarioId, acao, entidade, id, antes && JSON.stringify(antes), JSON.stringify(depois)]);
  }
}
