import { Injectable } from "@nestjs/common";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import type { Acesso, ExportacaoDados } from "../application/portas";
import type { ReferenciaRevisada } from "../domain/exportacao";

@Injectable()
export class ExportacaoPostgres implements ExportacaoDados {
  constructor(private readonly acesso: AcessoPostgres, private readonly empresas: EmpresaService) {}

  async acessar(ator: Ator, empresa: string | undefined, permissao: string): Promise<Acesso> {
    const resultado = await this.acesso.transacaoComCliente((tx) => this.empresas.autorizar(tx, ator, empresa, permissao));
    if ("erro" in resultado) throw resultado.erro;
    return { empresa: resultado.empresa.id, permissoes: resultado.empresa.permissoes };
  }

  itensRevisados(ator: Ator, acesso: Acesso, ids: string[]) {
    return this.acesso.transacaoComCliente(async (tx, client) => {
      await tx.contexto(ator.uid, ator.usuario.id, acesso.empresa);
      const { rows } = await client.query<ReferenciaRevisada>(`
        SELECT i.id::text AS id, i.quantidade::text AS valor, i.unidade, o.nome AS obra, d.nome_arquivo AS arquivo,
               d.revisao, i.aba, i.linha, i.status
        FROM item_planilha i
        JOIN documento d ON d.id = i.documento_id AND d.empresa_id = i.empresa_id
        JOIN obra o ON o.id = i.obra_id AND o.empresa_id = i.empresa_id
        WHERE i.empresa_id = $1 AND i.id = ANY($2::bigint[])
          AND i.status IN ('aprovado', 'corrigido') AND d.status <> 'superado'
      `, [acesso.empresa, ids]);
      return new Map(rows.map((row): [string, ReferenciaRevisada] => [row.id, {
        id: row.id, valor: row.valor, unidade: row.unidade, obra: row.obra, arquivo: row.arquivo,
        revisao: row.revisao, aba: row.aba, linha: Number(row.linha), status: row.status,
      }]));
    });
  }
}
