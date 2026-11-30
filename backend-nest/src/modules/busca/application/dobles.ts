import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import { BuscaIndisponivel, type Acesso, type Indice, type ItemEncontrado, type OrcamentoResumo, type TextoEncontrado } from "../domain/busca";
import { fornecedoresParecidos, type FornecedorNome } from "../domain/nome-parecido";
import type { BuscaDados, FiltroItens, Meili } from "./portas";

export type Documento = Record<string, unknown>;

function valor(documento: Documento, campo: string) {
  return documento[campo];
}

function lista(texto: string) {
  return texto.split(",").map((item) => item.trim().replace(/^"|"$/g, ""));
}

function atende(documento: Documento, filtro: string): boolean {
  let m = /^(\w+) = "?([^"]*)"?$/.exec(filtro);
  if (m) return String(valor(documento, m[1])) === m[2];
  m = /^(\w+) IN \[(.*)\]$/.exec(filtro);
  if (m) return lista(m[2]).includes(String(valor(documento, m[1])));
  m = /^(\w+) (\S+) TO (\S+)$/.exec(filtro);
  if (m) {
    const numero = Number(valor(documento, m[1]));
    return numero >= Number(m[2]) && numero <= Number(m[3]);
  }
  throw new Error(`filtro não suportado no dublê: ${filtro}`);
}

/** Meilisearch em memória com a semântica de filtro, `q`, `limit` e `offset` usada pelo serviço. */
export class MeiliFalso implements Meili {
  readonly chamadas: { indice: Indice; corpo: Record<string, unknown> }[] = [];
  indisponivel = false;
  resposta?: (indice: Indice, corpo: Record<string, unknown>) => Record<string, unknown>;
  ignorarFiltros = false;

  constructor(private readonly indices: Partial<Record<Indice, Documento[]>> = {}) {}

  async buscar(indice: Indice, corpo: Record<string, unknown>) {
    this.chamadas.push({ indice, corpo: structuredClone(corpo) });
    if (this.indisponivel) throw new BuscaIndisponivel();
    if (this.resposta) return this.resposta(indice, corpo);
    const filtros = (corpo.filter as string[] | undefined) ?? [];
    const q = String(corpo.q ?? "").toLowerCase();
    const casados = (this.indices[indice] ?? []).filter((documento) =>
      (this.ignorarFiltros || filtros.every((filtro) => atende(documento, filtro))) &&
      (!q || Object.values(documento).some((v) => typeof v === "string" && v.toLowerCase().includes(q))));
    const offset = Number(corpo.offset ?? 0);
    const hits = casados.slice(offset, offset + Number(corpo.limit ?? 20)).map((documento) => ({
      ...documento,
      ...(indice === "textos" && { _formatted: { texto: String(documento.texto) } }),
    }));
    return { hits, estimatedTotalHits: casados.length };
  }
}

function semEmpresa<T extends { empresa: string }>(linha: T): Omit<T, "empresa"> {
  const copia: Partial<T> = { ...linha };
  delete copia.empresa;
  return copia as Omit<T, "empresa">;
}

export const ATOR = { uid: "uid", usuario: { id: "u1", email: "a@b.c", nome: null }, origem: {} } as Ator;

export interface Tabelas {
  itens?: (ItemEncontrado & { empresa: string })[];
  textos?: (Omit<TextoEncontrado, "trecho"> & { empresa: string })[];
  orcamentos?: (OrcamentoResumo & { empresa: string })[];
  fornecedores?: (FornecedorNome & { empresa: string; insumos: string[] })[];
}

/** Postgres em memória: toda leitura é filtrada pela empresa do acesso, como o RLS e as consultas fazem. */
export class DadosFalsos implements BuscaDados {
  readonly leituras: string[] = [];

  constructor(
    private readonly tabelas: Tabelas = {},
    private readonly permissoes: Record<string, string[]> = {},
  ) {}

  async acessar(_ator: Ator, empresa: string | undefined, permissao: string): Promise<Acesso> {
    if (!empresa) throw new ErroAcesso(400, "Informe a empresa no header X-Empresa-Id");
    const permissoes = this.permissoes[empresa];
    if (!permissoes) throw new ErroAcesso(403, "Você não tem acesso a esta empresa");
    if (!permissoes.includes(permissao)) throw new ErroAcesso(403, "Sem permissão");
    return { empresa, permissoes };
  }

  async fornecedores(_ator: Ator, acesso: Acesso, termo: string) {
    this.leituras.push("fornecedores");
    const achados = fornecedoresParecidos(termo, (this.tabelas.fornecedores ?? []).filter((f) => f.empresa === acesso.empresa)) as
      (FornecedorNome & { insumos: string[]; nome_fantasia: string | null })[];
    return {
      nomes: achados.map((f) => f.nome_fantasia || f.razao_social).sort(),
      insumos: [...new Set(achados.flatMap((f) => f.insumos))].sort(),
    };
  }

  async itens(_ator: Ator, acesso: Acesso, ids: number[], filtro: FiltroItens) {
    this.leituras.push("itens");
    const encontrados = new Map<number, ItemEncontrado>();
    for (const { empresa, ...item } of this.tabelas.itens ?? []) {
      if (empresa !== acesso.empresa || !ids.includes(Number(item.id))) continue;
      if (filtro.obraId !== undefined && item.obra_id !== filtro.obraId) continue;
      if (filtro.insumoId !== undefined && item.insumo_id !== filtro.insumoId) continue;
      encontrados.set(Number(item.id), filtro.mostrarInsumo ? item : { ...item, insumo_id: null, insumo_codigo: null, insumo_nome: null });
    }
    return encontrados;
  }

  async textos(_ator: Ator, acesso: Acesso, ids: number[], obraId?: number) {
    this.leituras.push("textos");
    return new Map((this.tabelas.textos ?? [])
      .filter((t) => t.empresa === acesso.empresa && ids.includes(Number(t.id)) && (obraId === undefined || t.obra_id === obraId))
      .map((linha) => [Number(linha.id), semEmpresa(linha)]));
  }

  async orcamentos(_ator: Ator, acesso: Acesso, ids: string[], limite: number) {
    this.leituras.push("orcamentos");
    const verPrecos = acesso.permissoes.includes("preco:ver");
    return ids.flatMap((id) => (this.tabelas.orcamentos ?? [])
      .filter((o) => o.empresa === acesso.empresa && o.id === id)
      .map((linha) => ({ ...semEmpresa(linha), total: verPrecos ? linha.total : null }))).slice(0, limite);
  }
}
