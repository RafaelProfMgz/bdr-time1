import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import type { Acesso, PlanejamentoDados } from "../application/portas";
import { PyFloat, aparar, type ContextoTecnico, type Json } from "../domain/assistente";
import { decimalPython, type ObraReferencia } from "../domain/planejamento";

const CAMPOS_MEDIDOS = ["comprimento", "largura", "altura", "capacidade"] as const;
const STATUS_CONSULTAVEIS = ["aprovado", "corrigido"];

// Indicadores técnicos (sem dinheiro) que a IA recebe das obras semelhantes, pela chave normalizada do cabeçalho.
export const INDICADORES_IA: Record<string, string> = {
  "quantitativos_globais|area_construida": "Área construída (m²)",
  "quantitativos_globais|aco_civil_kg_orc": "Aço civil orçado (kg)",
  "quantitativos_globais|aco_civil_kg_proj": "Aço civil de projeto (kg)",
  "quantitativos_globais|aco_ca_50_60_kg_orc": "Aço CA-50/60 orçado (kg)",
  "quantitativos_globais|aco_ca_50_60_kg_proj": "Aço CA-50/60 de projeto (kg)",
  "quantitativos_globais|concreto_m3_orc": "Concreto orçado (m³)",
  "quantitativos_globais|concreto_m3_proj": "Concreto de projeto (m³)",
  "quantitativos_globais|pre_moldado_m3_orc": "Pré-moldado orçado (m³)",
  "quantitativos_globais|pre_moldado_m3_proj": "Pré-moldado de projeto (m³)",
  "quantitativos_globais|isopainel_m2": "Isopainel (m²)",
  "historico_geral|capacidade_toneladas": "Capacidade (t)",
  "historico_geral|capacidade_sacas": "Capacidade (sacas)",
  "historico_geral|prazo_real": "Prazo real",
  "historico_geral|histograma_medio": "Histograma médio",
  "historico_geral|m2_mes": "m²/mês",
  "historico_concreto|m3_orcado": "Concreto orçado (m³)",
  "historico_concreto|m3_projetado": "Concreto projetado (m³)",
  "historico_concreto|m3_executado": "Concreto executado (m³)",
};

const CAMPOS_ARMAZEM_TEXTO = new Set(["obra_referencia", "tipo", "produto", "parede", "tipo_estaca"]);
const CAMPOS_ARMAZEM = ["obra_referencia", "tipo", "produto", "parede", "vao", "comprimento", "area", "tipo_estaca", "peso_aco_total", "taxa_aco_m2"];

const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

/** Medida revisada como o `numero_do_campo` do legado: decimal finito e positivo, ou `null`. */
export function numeroDoCampo(valor: string | null | undefined): string | null {
  if (valor === null || valor === undefined) return null;
  const bruto = (valor.includes(",") ? aparar(valor).replaceAll(".", "").replaceAll(",", ".") : aparar(valor)).replaceAll("_", "");
  const partes = DECIMAL.exec(bruto);
  if (!partes || (!partes[2] && !partes[3])) return null;
  if (partes[1] === "-" || !/[1-9]/.test(`${partes[2]}${partes[3] ?? ""}`)) return null;
  return decimalPython(bruto);
}

type Obra = Omit<ObraReferencia, CampoMedido | "fundacao" | "arquivo">;
type CampoMedido = (typeof CAMPOS_MEDIDOS)[number];

@Injectable()
export class PlanejamentoPostgres implements PlanejamentoDados {
  constructor(private readonly acesso: AcessoPostgres, private readonly empresas: EmpresaService) {}

  async acessar(ator: Ator, empresa: string | undefined, permissao: string): Promise<Acesso> {
    const resultado = await this.acesso.transacaoComCliente((tx) => this.empresas.autorizar(tx, ator, empresa, permissao));
    if ("erro" in resultado) throw resultado.erro;
    return { empresa: resultado.empresa.id, permissoes: resultado.empresa.permissoes };
  }

  private comContexto<T>(ator: Ator, acesso: Acesso, executar: (client: PoolClient) => Promise<T>) {
    return this.acesso.transacaoComCliente(async (tx, client) => {
      await tx.contexto(ator.uid, ator.usuario.id, acesso.empresa);
      return executar(client);
    });
  }

  referencias(ator: Ator, acesso: Acesso, ids: number[]): Promise<ObraReferencia[]> {
    return this.comContexto(ator, acesso, async (client) => {
      const obras = (await client.query<Obra>(`
        SELECT id, nome, tipologia, cidade, uf, ano, area_m2::text AS area_m2, status
        FROM obra WHERE empresa_id = $1 AND id = ANY($2::bigint[])
        ORDER BY ano DESC NULLS LAST, id
      `, [acesso.empresa, ids])).rows;
      if (!obras.length) return [];
      const encontrados = obras.map(({ id }) => id);
      const campos = (await client.query<{ obra_id: number; campo: string; valor: string | null }>(`
        SELECT DISTINCT ON (obra_id, campo) obra_id, campo, valor
        FROM campo_extraido
        WHERE empresa_id = $1 AND obra_id = ANY($2::integer[]) AND campo = ANY($3::text[]) AND status = ANY($4::text[])
        ORDER BY obra_id, campo, id DESC
      `, [acesso.empresa, encontrados, [...CAMPOS_MEDIDOS, "fundacao"], STATUS_CONSULTAVEIS])).rows;
      const arquivos = (await client.query<{ obra_id: number; nome_arquivo: string }>(`
        SELECT DISTINCT ON (i.obra_id) i.obra_id, d.nome_arquivo
        FROM item_planilha i
        JOIN documento d ON d.id = i.documento_id AND d.empresa_id = i.empresa_id
        WHERE i.empresa_id = $1 AND i.obra_id = ANY($2::integer[])
          AND i.status = ANY($3::text[]) AND d.status <> 'superado'
        GROUP BY i.obra_id, d.id, d.nome_arquivo
        ORDER BY i.obra_id, count(*) DESC, d.id
      `, [acesso.empresa, encontrados, STATUS_CONSULTAVEIS])).rows;
      const valores = new Map(campos.map(({ obra_id, campo, valor }) => [`${obra_id}:${campo}`, valor]));
      const nomes = new Map(arquivos.map(({ obra_id, nome_arquivo }) => [obra_id, nome_arquivo]));
      return obras.map((obra) => ({
        id: obra.id,
        nome: obra.nome,
        tipologia: obra.tipologia,
        cidade: obra.cidade,
        uf: obra.uf,
        ano: obra.ano,
        area_m2: obra.area_m2 === null ? null : decimalPython(obra.area_m2),
        status: obra.status,
        comprimento: numeroDoCampo(valores.get(`${obra.id}:comprimento`)),
        largura: numeroDoCampo(valores.get(`${obra.id}:largura`)),
        altura: numeroDoCampo(valores.get(`${obra.id}:altura`)),
        capacidade: numeroDoCampo(valores.get(`${obra.id}:capacidade`)),
        fundacao: aparar(valores.get(`${obra.id}:fundacao`) ?? "") || null,
        arquivo: nomes.get(obra.id) ?? null,
      }));
    });
  }

  tipologias(ator: Ator, acesso: Acesso, limite: number): Promise<string[]> {
    return this.comContexto(ator, acesso, async (client) => (await client.query<{ tipologia: string }>(`
      SELECT DISTINCT tipologia FROM obra WHERE empresa_id = $1 AND tipologia IS NOT NULL ORDER BY tipologia LIMIT $2
    `, [acesso.empresa, limite])).rows.map(({ tipologia }) => tipologia));
  }

  contextoTecnico(ator: Ator, acesso: Acesso, obraIds: number[]): Promise<Map<number, ContextoTecnico>> {
    if (!obraIds.length) return Promise.resolve(new Map());
    return this.comContexto(ator, acesso, async (client) => {
      const contexto = new Map<number, ContextoTecnico>();
      const de = (obra: number) => {
        let item = contexto.get(obra);
        if (!item) contexto.set(obra, item = { indicadores: {}, armazens: [] });
        return item;
      };
      const indicadores = (await client.query<{
        obra_id: number; fonte: string; chave: string; valor: string; aba: string; linha: number; nome_arquivo: string;
      }>(`
        SELECT oi.obra_id, oi.fonte, oi.chave, oi.valor::text AS valor, oi.aba, oi.linha, d.nome_arquivo
        FROM obra_indicador oi
        JOIN documento d ON d.id = oi.documento_id AND d.empresa_id = oi.empresa_id
        WHERE oi.empresa_id = $1 AND oi.obra_id = ANY($2::integer[]) AND oi.status = ANY($3::text[])
          AND oi.valor IS NOT NULL AND oi.fonte || '|' || oi.chave = ANY($4::text[])
        ORDER BY oi.obra_id, oi.fonte, oi.linha, oi.id
      `, [acesso.empresa, obraIds, STATUS_CONSULTAVEIS, Object.keys(INDICADORES_IA)])).rows;
      for (const r of indicadores) {
        const rotulo = INDICADORES_IA[`${r.fonte}|${r.chave}`];
        const item = de(r.obra_id);
        if (!(rotulo in item.indicadores)) {
          item.indicadores[rotulo] = { valor: new PyFloat(Number(r.valor)), origem: `${r.nome_arquivo} · ${r.aba} · linha ${r.linha}` };
        }
      }
      const armazens = (await client.query<Record<string, string | number | null>>(`
        SELECT obra_id, obra_referencia, tipo, produto, parede, vao::text AS vao, comprimento::text AS comprimento,
               area::text AS area, tipo_estaca, peso_aco_total::text AS peso_aco_total, taxa_aco_m2::text AS taxa_aco_m2, aba, linha
        FROM armazem_graneleiro
        WHERE empresa_id = $1 AND obra_id = ANY($2::integer[]) AND status = ANY($3::text[])
        ORDER BY id
      `, [acesso.empresa, obraIds, STATUS_CONSULTAVEIS])).rows;
      for (const a of armazens) {
        const dados: Record<string, Json> = {};
        for (const campo of CAMPOS_ARMAZEM) {
          const valor = a[campo];
          if (valor === null || valor === undefined) continue;
          dados[campo] = CAMPOS_ARMAZEM_TEXTO.has(campo) ? String(valor) : new PyFloat(Number(valor));
        }
        dados.origem = `${a.aba} · linha ${a.linha}`;
        de(Number(a.obra_id)).armazens.push(dados);
      }
      return contexto;
    });
  }
}
