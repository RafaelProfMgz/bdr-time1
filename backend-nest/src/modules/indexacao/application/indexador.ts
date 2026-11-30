import { isDeepStrictEqual } from "node:util";
import type { Documento } from "../domain/documentos";
import { TABELAS_HISTORICO } from "../domain/documentos";
import { CONFIG_INDICES, INDICES, LOTE_HISTORICO, TAMANHO_LOTE, type Indice } from "../domain/indices";
import { ErroTransitorio, MeiliErro, type DadosIndexacao, type FonteVarredura, type Indices, type Meili } from "./portas";

export type Modo = "ativo" | "homologacao";
export type Totais = Record<Indice, number>;

export interface Saida {
  log(mensagem: string): void;
  warn(mensagem: string): void;
}

export interface OpcoesIndexador {
  modo: Modo;
  dormir?: (ms: number) => Promise<void>;
  /** Prazo para `reindexar` drenar os marcadores. */
  prazoMs?: number;
  agora?: () => number;
  saida?: Saida;
}

const PRAZO_PADRAO_MS = 30 * 60_000;
const vazios = (): Totais => ({ itens: 0, textos: 0, obras: 0, orcamentos: 0, historico: 0 });

function pedacos<T>(lista: T[], tamanho: number) {
  const partes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) partes.push(lista.slice(i, i + tamanho));
  return partes;
}

/**
 * Porta de `indexador_busca.py` e `indexar_tudo.py`. No modo `ativo` usa os marcadores do legado (fila
 * `item_busca_pendente`, `indexado_em`, `metadados.texto_indexado`) e IDs determinísticos: reprocessar
 * regrava os mesmos documentos. No modo `homologacao` não toca em marcador algum: reconstrói um índice com
 * prefixo próprio a partir do Postgres.
 */
export class Indexador {
  private readonly dormir: (ms: number) => Promise<void>;
  private readonly prazoMs: number;
  private readonly agora: () => number;
  private readonly saida: Saida;
  readonly modo: Modo;

  constructor(private readonly dados: DadosIndexacao, private readonly indices: Indices, opcoes: OpcoesIndexador) {
    this.modo = opcoes.modo;
    this.dormir = opcoes.dormir ?? ((ms) => new Promise((resolver) => setTimeout(resolver, ms)));
    this.prazoMs = opcoes.prazoMs ?? PRAZO_PADRAO_MS;
    this.agora = opcoes.agora ?? Date.now;
    this.saida = opcoes.saida ?? { log: () => undefined, warn: () => undefined };
  }

  /** Cria os índices que faltam e aplica a configuração quando ela difere. */
  async prepararIndices(): Promise<void> {
    for (const nome of INDICES) await this.prepararIndice(nome);
    this.saida.log("Índices de busca configurados");
  }

  private async prepararIndice(nome: Indice) {
    const meili = this.indices[nome];
    let existente: Record<string, unknown> | undefined;
    try {
      existente = await meili.requisicao("GET", meili.caminhoIndice);
    } catch (erro) {
      if (!(erro instanceof MeiliErro) || !erro.naoEncontrado) throw erro;
    }
    if (existente === undefined) {
      // O backfill é gravado antes de criar o índice, para sobreviver a um reinício nessa etapa.
      if (nome === "itens" && this.modo === "ativo") await this.dados.semearItensPendentes();
      await meili.escrever("POST", "/indexes", { uid: meili.uid, primaryKey: "id" });
    } else if (nome === "itens" && existente.primaryKey !== "id") {
      throw new MeiliErro("A chave primária do índice precisa ser id");
    }
    const configuracao = await meili.requisicao("GET", `${meili.caminhoIndice}/settings`);
    const desejada = CONFIG_INDICES[nome];
    if (Object.entries(desejada).some(([campo, valor]) => !isDeepStrictEqual(configuracao[campo], valor))) {
      await meili.escrever("PATCH", `${meili.caminhoIndice}/settings`, desejada);
    }
  }

  private async gravar(meili: Meili, documentos: Documento[]) {
    for (const parte of pedacos(documentos, TAMANHO_LOTE)) {
      await meili.escrever("POST", `${meili.caminhoIndice}/documents`, parte);
    }
  }

  /** Um ciclo de todas as fontes. Devolve quantos registros processou. */
  async passo(): Promise<number> {
    this.exigir("ativo");
    return (await this.alterados("orcamento")) + (await this.alterados("obra")) + (await this.itens())
      + (await this.textos()) + (await this.historico());
  }

  private async itens() {
    const meili = this.indices.itens;
    return this.dados.indexarItens(async (documentos, removidos) => {
      if (documentos.length) await meili.escrever("POST", `${meili.caminhoIndice}/documents`, documentos);
      if (removidos.length) await meili.escrever("POST", `${meili.caminhoIndice}/documents/delete-batch`, removidos);
    });
  }

  private async alterados(tipo: "obra" | "orcamento") {
    const meili = tipo === "obra" ? this.indices.obras : this.indices.orcamentos;
    return this.dados.indexarAlterados(tipo, async (documentos) => {
      if (documentos.length) await meili.escrever("POST", `${meili.caminhoIndice}/documents`, documentos);
    });
  }

  private async textos() {
    const meili = this.indices.textos;
    return this.dados.indexarTextos(async (documentoId, documentos) => {
      // Remove o que havia do documento (partes que sumiram) antes de regravar.
      await meili.escrever("POST", `${meili.caminhoIndice}/documents/delete`, { filter: `documento_id = ${documentoId}` });
      await this.gravar(meili, documentos);
    });
  }

  private async historico() {
    const meili = this.indices.historico;
    return this.dados.indexarHistorico(async (documentos) => {
      if (documentos.length) await meili.escrever("POST", `${meili.caminhoIndice}/documents`, documentos);
    }, LOTE_HISTORICO);
  }

  /** Laço contínuo do indexador. Falha de dependência adia o ciclo; qualquer outra falha derruba o processo. */
  async executar(continuar: () => boolean): Promise<void> {
    this.exigir("ativo");
    while (continuar()) {
      try {
        await this.prepararIndices();
        while (continuar()) {
          if (!(await this.passo())) await this.dormir(2000);
        }
      } catch (erro) {
        if (!(erro instanceof ErroTransitorio)) throw erro;
        this.saida.warn(`Indexação adiada: ${erro.message}`);
      }
      if (continuar()) await this.dormir(5000);
    }
  }

  /** Porta de `indexar_tudo`: esvazia os índices, marca tudo e processa até não sobrar pendência. */
  async reindexar(): Promise<{ marcados: Totais; indexados: Totais }> {
    this.exigir("ativo");
    await this.prepararIndices();
    for (const nome of INDICES) {
      const meili = this.indices[nome];
      await meili.escrever("DELETE", `${meili.caminhoIndice}/documents`);
    }
    const marcados = await this.dados.marcarTudo();
    const indexados = vazios();
    const passos: [Indice, () => Promise<number>][] = [
      ["orcamentos", () => this.alterados("orcamento")], ["obras", () => this.alterados("obra")],
      ["itens", () => this.itens()], ["textos", () => this.textos()], ["historico", () => this.historico()],
    ];
    const prazo = this.agora() + this.prazoMs;
    while (this.agora() < prazo) {
      let trabalhou = false;
      for (const [nome, passo] of passos) {
        const n = await passo();
        if (n) {
          indexados[nome] += n;
          trabalhou = true;
          break;
        }
      }
      if (trabalhou) continue;
      if (Object.values(await this.dados.pendentes()).every((n) => n === 0)) return { marcados, indexados };
      await this.dormir(1000); // outro consumidor está com um lote
    }
    throw new Error("Indexação não terminou no prazo");
  }

  /** Reconstrói o índice de homologação sem tocar nos marcadores. Reprocessar converge para o mesmo conteúdo. */
  async homologar(): Promise<Totais> {
    this.exigir("homologacao");
    await this.prepararIndices();
    for (const nome of INDICES) {
      const meili = this.indices[nome];
      await meili.escrever("DELETE", `${meili.caminhoIndice}/documents`);
    }
    const totais = vazios();
    const fontes: [FonteVarredura, Indice][] = [
      ["itens", "itens"], ["textos", "textos"], ["obras", "obras"], ["orcamentos", "orcamentos"],
    ];
    for (const [fonte, indice] of fontes) {
      totais[indice] += await this.copiar(this.indices[indice], (apos) => this.dados.varrer(fonte, apos, TAMANHO_LOTE));
    }
    for (const tabela of Object.keys(TABELAS_HISTORICO)) {
      totais.historico += await this.copiar(this.indices.historico, (apos) =>
        this.dados.varrerHistorico(tabela, apos, LOTE_HISTORICO));
    }
    return totais;
  }

  private async copiar(meili: Meili, ler: (apos: string | null) => Promise<{ documentos: Documento[]; proximo: string | null }>) {
    let total = 0;
    let apos: string | null = null;
    do {
      const pagina = await ler(apos);
      await this.gravar(meili, pagina.documentos);
      total += pagina.documentos.length;
      apos = pagina.proximo;
    } while (apos !== null);
    return total;
  }

  private exigir(modo: Modo) {
    if (this.modo !== modo) throw new Error(`Operação do modo ${modo}; o indexador está em ${this.modo}`);
  }
}
