import { Injectable } from "@nestjs/common";
import type { ContagensDoPainel, PainelRepositorio } from "../application/painel.service";
import { CAMPOS_EXTRAIDOS } from "../domain/painel";
import { UNIDADES_CONHECIDAS } from "../domain/revisao-lote";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import { naEmpresa } from "./transacao-empresa";

const vigente = "JOIN documento d ON d.id = r.documento_id AND d.empresa_id = r.empresa_id AND d.status <> 'superado'";

export const contarPainel = `
  WITH itens AS (
    SELECT r.unidade, r.aba, r.linha, r.status FROM item_planilha r ${vigente} WHERE r.empresa_id = $1
  ), campos AS (
    SELECT r.obra_id, r.campo, r.valor, r.pagina, r.status FROM campo_extraido r ${vigente} WHERE r.empresa_id = $1
  )
  SELECT
    (SELECT count(*)::int FROM obra WHERE empresa_id = $1) AS obras,
    (SELECT json_build_object(
       'cidade', count(*) FILTER (WHERE btrim(coalesce(cidade, '')) <> ''),
       'uf', count(*) FILTER (WHERE btrim(coalesce(uf, '')) <> ''),
       'ano', count(ano),
       'area_m2', count(area_m2))
     FROM obra WHERE empresa_id = $1) AS campos_da_obra,
    (SELECT coalesce(json_object_agg(campo, obras), '{}'::json) FROM (
       SELECT campo, count(DISTINCT obra_id)::int AS obras FROM campos
       WHERE campo = ANY($2::text[]) AND status IN ('aprovado', 'corrigido') AND btrim(coalesce(valor, '')) <> ''
       GROUP BY campo) t) AS campos_extraidos_por_obra,
    (SELECT count(*)::int FROM itens) AS itens,
    (SELECT count(*)::int FROM itens WHERE lower(btrim(unidade)) = ANY($3::text[])) AS unidades_conhecidas,
    (SELECT count(*)::int FROM itens WHERE btrim(aba) <> '' AND linha > 0) AS itens_com_fonte,
    (SELECT count(*)::int FROM campos) AS campos_extraidos,
    (SELECT count(*)::int FROM campos WHERE pagina IS NOT NULL) AS campos_com_fonte,
    (SELECT count(*)::int FROM (SELECT status FROM itens UNION ALL SELECT status FROM campos) s
     WHERE status IN ('aprovado', 'corrigido')) AS revisados,
    (SELECT count(*)::int FROM (SELECT status FROM itens UNION ALL SELECT status FROM campos) s
     WHERE status = 'pendente') AS pendentes,
    (SELECT count(*)::int FROM (SELECT status FROM itens UNION ALL SELECT status FROM campos) s
     WHERE status = 'rejeitado') AS rejeitados`;

interface LinhaDoPainel extends Omit<ContagensDoPainel, "campos"> {
  campos_da_obra: Record<string, number>;
  campos_extraidos_por_obra: Record<string, number>;
}

@Injectable()
export class PainelPostgres implements PainelRepositorio {
  constructor(private readonly acesso: AcessoPostgres, private readonly empresas: EmpresaService) {}

  contar(ator: Ator, empresa: string | undefined, permissao: string) {
    return naEmpresa(this.acesso, this.empresas, ator, empresa, permissao, async (client, vinculo) => {
      const { rows: [linha] } = await client.query<LinhaDoPainel>(contarPainel,
        [vinculo.id, [...CAMPOS_EXTRAIDOS], [...UNIDADES_CONHECIDAS]]);
      const { campos_da_obra, campos_extraidos_por_obra, ...resto } = linha;
      return { ...resto, campos: { ...campos_da_obra, ...campos_extraidos_por_obra } };
    });
  }
}
