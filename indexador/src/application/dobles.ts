import {
  documentoHistorico, documentoItem, documentoObra, documentoOrcamento, documentoTexto, TABELAS_HISTORICO, type Documento,
} from "../domain/documentos";
import { INDICES, SUFIXOS } from "../domain/indices";
import {
  MeiliErro, type DadosIndexacao, type FonteVarredura, type Indices, type Meili, type Pagina, type Pendentes,
} from "./portas";

type Linha = Record<string, unknown>;

/** Estado de um Meilisearch em memória: índice → (id → documento), com a configuração aplicada. */
export class ServidorMeiliFalso {
  readonly indices = new Map<string, Map<string, Documento>>();
  readonly configuracoes = new Map<string, Record<string, unknown>>();
  readonly escritas: { metodo: string; caminho: string; dados: unknown }[] = [];
  falhasRestantes = 0;

  documentos(uid: string) {
    return [...(this.indices.get(uid)?.values() ?? [])];
  }

  contagemPorEmpresa(uid: string) {
    const contagem: Record<string, number> = {};
    for (const doc of this.documentos(uid)) {
      const empresa = String(doc.empresa_id);
      contagem[empresa] = (contagem[empresa] ?? 0) + 1;
    }
    return contagem;
  }
}

class IndiceMeiliFalso implements Meili {
  readonly caminhoIndice: string;

  constructor(private readonly servidor: ServidorMeiliFalso, readonly uid: string) {
    this.caminhoIndice = `/indexes/${uid}`;
  }

  async requisicao(metodo: string, caminho: string): Promise<Record<string, unknown>> {
    if (this.servidor.falhasRestantes > 0) {
      this.servidor.falhasRestantes--;
      throw new MeiliErro("Falha de comunicação com o Meilisearch");
    }
    if (metodo === "GET" && caminho === this.caminhoIndice) {
      if (!this.servidor.indices.has(this.uid)) throw new MeiliErro("Meilisearch respondeu HTTP 404", true);
      return { uid: this.uid, primaryKey: "id" };
    }
    if (metodo === "GET" && caminho === `${this.caminhoIndice}/settings`) {
      return this.servidor.configuracoes.get(this.uid) ?? {};
    }
    throw new Error(`requisição não suportada no dublê: ${metodo} ${caminho}`);
  }

  async escrever(metodo: string, caminho: string, dados?: unknown): Promise<void> {
    if (this.servidor.falhasRestantes > 0) {
      this.servidor.falhasRestantes--;
      throw new MeiliErro("Falha de comunicação com o Meilisearch");
    }
    this.servidor.escritas.push({ metodo, caminho, dados });
    const { indices, configuracoes } = this.servidor;
    if (metodo === "POST" && caminho === "/indexes") {
      indices.set(this.uid, new Map());
    } else if (metodo === "PATCH" && caminho === `${this.caminhoIndice}/settings`) {
      configuracoes.set(this.uid, { ...configuracoes.get(this.uid), ...(dados as Record<string, unknown>) });
    } else if (metodo === "POST" && caminho === `${this.caminhoIndice}/documents`) {
      const indice = this.obter();
      for (const doc of dados as Documento[]) {
        if (!doc.empresa_id) throw new Error("documento sem empresa_id");
        indice.set(String(doc.id), doc);
      }
    } else if (metodo === "POST" && caminho === `${this.caminhoIndice}/documents/delete-batch`) {
      for (const id of dados as string[]) this.obter().delete(id);
    } else if (metodo === "POST" && caminho === `${this.caminhoIndice}/documents/delete`) {
      const m = /^documento_id = (\d+)$/.exec((dados as { filter: string }).filter);
      if (!m) throw new Error("filtro não suportado no dublê");
      for (const [id, doc] of this.obter()) if (String(doc.documento_id) === m[1]) this.obter().delete(id);
    } else if (metodo === "DELETE" && caminho === `${this.caminhoIndice}/documents`) {
      this.obter().clear();
    } else {
      throw new Error(`escrita não suportada no dublê: ${metodo} ${caminho}`);
    }
  }

  private obter() {
    const indice = this.servidor.indices.get(this.uid);
    if (!indice) throw new MeiliErro("Meilisearch respondeu HTTP 404", true);
    return indice;
  }
}

export function indicesFalsos(servidor: ServidorMeiliFalso, prefixo: string): Indices {
  return Object.fromEntries(INDICES.map((i) => [i, new IndiceMeiliFalso(servidor, `${prefixo}${SUFIXOS[i]}`)])) as unknown as Indices;
}

interface Marcado<T> {
  linha: T;
  atualizado: number;
  indexado: number | null;
}

/** PostgreSQL em memória com os marcadores da fila e de `indexado_em`. Os documentos saem dos construtores do domínio. */
export class DadosFalsos implements DadosIndexacao {
  /** `consultavel` espelha `status in (aprovado, corrigido)` e documento não superado. */
  itens = new Map<number, { linha: Linha; consultavel: boolean }>();
  fila: { id: number; item_id: number }[] = [];
  obras: Marcado<Linha>[] = [];
  medidas = new Map<number, Record<string, number | null>>();
  orcamentos: Marcado<Linha>[] = [];
  documentos: { id: number; lido_em: string | null; texto_indexado: string | null; textos: Linha[] }[] = [];
  historico: Record<string, Marcado<Linha>[]> = {};
  semeou = 0;
  lote = 200;
  private proximoEvento = 1;

  enfileirar(itemId: number) {
    this.fila.push({ id: this.proximoEvento++, item_id: itemId });
  }

  async semearItensPendentes() {
    this.semear();
  }

  private semear() {
    this.semeou++;
    const na = new Set(this.fila.map((e) => e.item_id));
    for (const [id, { consultavel }] of this.itens) if (consultavel && !na.has(id)) this.enfileirar(id);
  }

  async indexarItens(escrever: (documentos: Documento[], removidos: string[]) => Promise<void>) {
    const eventos = this.fila.slice(0, this.lote);
    if (!eventos.length) return 0;
    const ids = [...new Set(eventos.map((e) => e.item_id))];
    const documentos = ids.flatMap((id) => {
      const item = this.itens.get(id);
      return item?.consultavel ? [documentoItem(item.linha)] : [];
    });
    const presentes = new Set(documentos.map((d) => d.id));
    await escrever(documentos, ids.map(String).filter((id) => !presentes.has(id)).sort());
    this.fila = this.fila.filter((e) => !eventos.includes(e));
    return eventos.length;
  }

  async indexarAlterados(tipo: "obra" | "orcamento", escrever: (documentos: Documento[]) => Promise<void>) {
    const tabela = tipo === "obra" ? this.obras : this.orcamentos;
    const pendentes = tabela.filter((m) => m.indexado === null || m.indexado < m.atualizado).slice(0, this.lote);
    if (!pendentes.length) return 0;
    await escrever(pendentes.map((m) => (tipo === "obra"
      ? documentoObra(m.linha, this.medidas.get(m.linha.id as number)) : documentoOrcamento(m.linha))));
    for (const m of pendentes) m.indexado = m.atualizado;
    return pendentes.length;
  }

  async indexarTextos(escrever: (documentoId: number, documentos: Documento[]) => Promise<void>) {
    const lidos = this.documentos.filter((d) => d.lido_em !== null && d.texto_indexado !== d.lido_em).slice(0, 20);
    for (const doc of lidos) {
      await escrever(doc.id, doc.textos.map(documentoTexto));
      doc.texto_indexado = doc.lido_em;
    }
    return lidos.length;
  }

  async indexarHistorico(escrever: (documentos: Documento[]) => Promise<void>) {
    let total = 0;
    for (const [tabela, linhas] of Object.entries(this.historico)) {
      const pendentes = linhas.filter((m) => m.indexado === null || m.indexado < m.atualizado);
      if (!pendentes.length) continue;
      await escrever(pendentes.map((m) => documentoHistorico(tabela, m.linha)));
      for (const m of pendentes) m.indexado = m.atualizado;
      total += pendentes.length;
    }
    return total;
  }

  async marcarTudo(): Promise<Pendentes> {
    this.semear();
    for (const d of this.documentos) if (d.lido_em !== null) d.texto_indexado = null;
    for (const m of [...this.obras, ...this.orcamentos, ...Object.values(this.historico).flat()]) m.indexado = null;
    return this.pendentes();
  }

  async pendentes(): Promise<Pendentes> {
    const marcados = (lista: Marcado<Linha>[]) => lista.filter((m) => m.indexado === null || m.indexado < m.atualizado).length;
    return {
      itens: this.fila.length,
      textos: this.documentos.filter((d) => d.lido_em !== null && d.texto_indexado !== d.lido_em).length,
      obras: marcados(this.obras), orcamentos: marcados(this.orcamentos),
      historico: Object.values(this.historico).reduce((n, l) => n + marcados(l), 0),
    };
  }

  private pagina(docs: { id: number; documento: Documento }[], apos: string | null, limite: number): Pagina {
    const restantes = docs.filter((d) => apos === null || d.id > Number(apos)).sort((a, b) => a.id - b.id);
    const lote = restantes.slice(0, limite);
    return { documentos: lote.map((d) => d.documento), proximo: lote.length < limite ? null : String(lote[lote.length - 1]?.id) };
  }

  async varrer(fonte: FonteVarredura, apos: string | null, limite: number) {
    const docs = {
      itens: () => [...this.itens].filter(([, i]) => i.consultavel).map(([id, i]) => ({ id, documento: documentoItem(i.linha) })),
      obras: () => this.obras.map((m) => ({ id: m.linha.id as number,
        documento: documentoObra(m.linha, this.medidas.get(m.linha.id as number)) })),
      orcamentos: () => this.orcamentos.map((m, i) => ({ id: i + 1, documento: documentoOrcamento(m.linha) })),
      textos: () => this.documentos.filter((d) => d.lido_em !== null)
        .flatMap((d) => d.textos.map((t) => ({ id: d.id, documento: documentoTexto(t) }))),
    }[fonte]();
    return this.pagina(docs, apos, limite);
  }

  async varrerHistorico(tabela: string, apos: string | null, limite: number) {
    if (!(tabela in TABELAS_HISTORICO)) throw new Error("tabela desconhecida");
    return this.pagina((this.historico[tabela] ?? []).map((m) => ({
      id: m.linha.id as number, documento: documentoHistorico(tabela, m.linha) })), apos, limite);
  }
}
