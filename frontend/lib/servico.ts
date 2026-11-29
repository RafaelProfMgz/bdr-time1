import type { ObraDeReferenciaDoAcervo } from "@/lib/acervo";
import { ApiErro, chamarApi, consultarAcervo } from "@/lib/api";
import { extrairChaves, gerarMarkdown, lacunasDoPedido } from "@/lib/extracao";
import {
  executarPlanejamentoComProgresso,
  type ProgressoPlanejamento,
} from "@/lib/progresso-planejamento";
import type {
  ChavesPedido,
  Fundacao,
  ItemOrcamento,
  ItemPlanilha,
  Obra,
  ObraSemelhante,
  ResultadoPlanejamento,
  Tipologia,
} from "@/lib/tipos";

// Fachada de dados do Planejar. As obras e os itens vêm da API (só o que foi revisado).
// A extração das chaves roda no front; o ranking por semelhança roda no backend (scikit-learn).

export class ErroPedido extends Error {
  constructor(
    message: string,
    public readonly lacunas: string[] = [],
  ) {
    super(message);
    this.name = "ErroPedido";
  }
}

export const FORMATOS_ACEITOS = [".pdf", ".xlsx", ".csv", ".txt", ".md"];
export const TAMANHO_MAXIMO = 10 * 1024 * 1024;
/** Quantas obras semelhantes têm os itens carregados para o quadro de materiais. */
const MAXIMO_DETALHADAS = 30;

type DetalheDaApi = ObraDeReferenciaDoAcervo & {
  itens: {
    id: string;
    descricao: string;
    unidade: string | null;
    quantidade: string | null;
    custo_unitario: string | null;
    nome_arquivo: string;
    revisao: string | null;
    aba: string;
    linha: number;
  }[];
};

const numero = (v: string | null) => (v === null ? null : Number(v));

function obraDaApi(o: ObraDeReferenciaDoAcervo, itens: ItemPlanilha[] = []): Obra {
  return {
    id: String(o.id),
    nome: o.nome,
    tipologia: o.tipologia as Tipologia,
    cidade: o.cidade,
    uf: o.uf,
    ano: o.ano,
    comprimento: numero(o.comprimento),
    largura: numero(o.largura),
    altura: numero(o.altura),
    area: numero(o.area_m2),
    capacidade: numero(o.capacidade),
    fundacao: o.fundacao as Fundacao | null,
    arquivo: o.arquivo,
    itens,
  };
}

function itensDaApi(d: DetalheDaApi): ItemPlanilha[] {
  // Item sem quantidade não entra no quadro: não há valor a comparar (nunca vira zero).
  return d.itens.flatMap((i) =>
    i.quantidade === null
      ? []
      : [{
          id: i.id,
          descricao: i.descricao,
          unidade: i.unidade ?? "",
          quantidade: Number(i.quantidade),
          custoUnitario: numero(i.custo_unitario),
          origem: { obra: d.nome, arquivo: i.nome_arquivo, aba: i.aba, linha: i.linha, itemId: i.id },
        }],
  );
}

type SemelhanteDaApi = {
  obra: ObraDeReferenciaDoAcervo;
  similaridade: number;
  comparados: { campo: string; diferenca_pct: number }[];
  ausentes: string[];
};

const CAMPOS_COMPARAVEIS = ["area", "capacidade", "comprimento", "largura", "altura", "fundacao", "uf"] as const;

function temChaveComparavel(chaves: ChavesPedido): boolean {
  return CAMPOS_COMPARAVEIS.some((c) => chaves[c] !== null);
}

/** Obras ordenadas por semelhança aproximada (POST /planejamento/semelhantes). */
async function buscarSemelhantes(
  empresa: string,
  chaves: ChavesPedido,
  signal?: AbortSignal,
): Promise<ObraSemelhante[]> {
  const { semelhantes } = await chamarApi<{ semelhantes: SemelhanteDaApi[] }>(
    empresa,
    "/planejamento/semelhantes",
    "POST",
    {
      tipologia: chaves.tipologia,
      area: chaves.area,
      capacidade: chaves.capacidade,
      comprimento: chaves.comprimento,
      largura: chaves.largura,
      altura: chaves.altura,
      fundacao: chaves.fundacao,
      uf: chaves.uf,
    },
    signal,
  );
  return semelhantes.map(deSemelhanteDaApi);
}

async function detalhar(empresa: string, id: string, signal?: AbortSignal): Promise<Obra> {
  const d = await consultarAcervo<DetalheDaApi>(empresa, `/referencias/${encodeURIComponent(id)}`, signal);
  return obraDaApi(d, itensDaApi(d));
}

/** Texto do arquivo anexado ao pedido. A leitura (PDF, XLSX, CSV, TXT, MD) é feita na API. */
export async function lerArquivoDoPedido(
  empresa: string,
  arquivo: File,
  signal?: AbortSignal,
): Promise<string> {
  const ext = arquivo.name.slice(arquivo.name.lastIndexOf(".")).toLowerCase();
  if (!FORMATOS_ACEITOS.includes(ext)) {
    throw new ErroPedido(`Formato ${ext || "desconhecido"} não aceito. Envie PDF, XLSX, CSV, TXT ou MD.`);
  }
  if (arquivo.size > TAMANHO_MAXIMO) {
    throw new ErroPedido("Arquivo maior que 10 MB. Envie um arquivo menor ou cole o texto.");
  }
  const corpo = new FormData();
  corpo.append("arquivo", arquivo);
  const { texto } = await chamarApi<{ texto: string }>(
    empresa,
    "/pedidos/arquivo",
    "POST",
    corpo,
    signal,
  );
  return texto;
}

/** Converte o áudio gravado em texto. A transcrição roda no backend (o áudio não sai da BDR). */
export async function transcreverAudio(empresa: string, audio: Blob): Promise<string> {
  const tipo = audio.type.includes("ogg") ? "ogg" : audio.type.includes("mp4") ? "m4a" : "webm";
  const corpo = new FormData();
  corpo.append("audio", audio, `pedido.${tipo}`);
  const { texto } = await chamarApi<{ texto: string }>(empresa, "/pedidos/transcricao", "POST", corpo);
  return texto;
}

type RespostaDoAssistente = {
  entendimento: string;
  chaves: {
    tipologia: string;
    area: string | null;
    capacidade: string | null;
    comprimento: string | null;
    largura: string | null;
    altura: string | null;
    fundacao: string | null;
    uf: string | null;
  };
  resposta: string | null;
  semelhantes: SemelhanteDaApi[];
};

function deSemelhanteDaApi(s: SemelhanteDaApi): ObraSemelhante {
  return {
    obra: obraDaApi(s.obra),
    similaridade: s.similaridade,
    comparados: s.comparados.map((c) => ({ campo: c.campo, diferencaPct: c.diferenca_pct })),
    ausentes: s.ausentes,
  };
}

/** IA (Bedrock) entende o pedido, monta as chaves, busca e comenta (POST /planejamento/assistente). */
async function perguntarAoAssistente(
  empresa: string,
  pedido: string,
  cidade: string | null,
  signal?: AbortSignal,
): Promise<{ chaves: ChavesPedido; entendimento: string; resposta: string | null; semelhantes: ObraSemelhante[] }> {
  const r = await chamarApi<RespostaDoAssistente>(
    empresa,
    "/planejamento/assistente",
    "POST",
    { pergunta: pedido.slice(0, 2000) },
    signal,
  );
  return {
    entendimento: r.entendimento,
    resposta: r.resposta,
    semelhantes: r.semelhantes.map(deSemelhanteDaApi),
    chaves: {
      tipologia: r.chaves.tipologia as Tipologia,
      area: numero(r.chaves.area),
      capacidade: numero(r.chaves.capacidade),
      comprimento: numero(r.chaves.comprimento),
      largura: numero(r.chaves.largura),
      altura: numero(r.chaves.altura),
      fundacao: r.chaves.fundacao as Fundacao | null,
      uf: r.chaves.uf,
      cidade,
    },
  };
}

/** Sem IA: chaves pela extração local e lista por /planejamento/semelhantes. */
async function planejarSemIa(
  empresa: string,
  extracao: ReturnType<typeof extrairChaves>,
  lacunas: string[],
  signal?: AbortSignal,
) {
  if (!extracao.chaves.tipologia) {
    throw new ErroPedido(
      "Não identifiquei a tipologia da obra. Informe, por exemplo: armazém graneleiro, silo metálico, barracão industrial, galpão de classificação, casa de máquinas ou unidade de beneficiamento de grãos.",
      lacunas,
    );
  }
  if (!temChaveComparavel(extracao.chaves)) {
    throw new ErroPedido(
      "O pedido não traz medidas para comparar. Informe área, capacidade, dimensões, UF ou tipo de fundação.",
      lacunas,
    );
  }
  return buscarSemelhantes(empresa, extracao.chaves, signal);
}

export type OpcoesPlanejamento = {
  aoProgredir?: (progresso: ProgressoPlanejamento) => void;
  signal?: AbortSignal;
};

export async function planejar(
  empresa: string,
  pedido: string,
  opcoes: OpcoesPlanejamento = {},
): Promise<ResultadoPlanejamento> {
  const inicio = performance.now();
  let chavesPlanejamento: ChavesPedido | null = null;
  let entendimento: string | null = null;
  let respostaIa: string | null = null;

  const fluxo = await executarPlanejamentoComProgresso(
    {
      lerPedido: () => {
        const texto = pedido.trim();
        if (!texto) throw new ErroPedido("Descreva o pedido ou anexe um arquivo.");

        return { texto, extracao: extrairChaves(texto) };
      },
      buscarAcervo: async ({ texto, extracao }) => {
        try {
          const ia = await perguntarAoAssistente(
            empresa,
            texto,
            extracao.chaves.cidade,
            opcoes.signal,
          );
          chavesPlanejamento = ia.chaves;
          entendimento = ia.entendimento;
          respostaIa = ia.resposta;
          return ia.semelhantes;
        } catch (erro) {
          if (!(erro instanceof ApiErro && erro.status === 503)) throw erro;
          chavesPlanejamento = extracao.chaves;
          return planejarSemIa(
            empresa,
            extracao,
            lacunasDoPedido(extracao.chaves),
            opcoes.signal,
          );
        }
      },
      comparar: (_contexto, semelhantes) => semelhantes,
      carregarMaterial: (semelhante) => detalhar(
        empresa,
        semelhante.obra.id,
        opcoes.signal,
      ),
      limiteDetalhes: MAXIMO_DETALHADAS,
    },
    opcoes.aoProgredir,
  );

  const chaves = chavesPlanejamento ?? fluxo.pedido.extracao.chaves;
  const lacunas = lacunasDoPedido(chaves);
  const porId = new Map(fluxo.detalhes.map((obra) => [obra.id, obra]));
  return {
    pedido: fluxo.pedido.texto,
    chaves,
    markdown: gerarMarkdown({ ...fluxo.pedido.extracao, chaves }),
    lacunas,
    semelhantes: fluxo.obras.map((semelhante) => ({
      ...semelhante,
      obra: porId.get(semelhante.obra.id) ?? semelhante.obra,
    })),
    tempoMs: Math.round(performance.now() - inicio),
    entendimento,
    respostaIa,
  };
}

export function obterObra(empresa: string, id: string, signal?: AbortSignal): Promise<Obra> {
  return detalhar(empresa, id, signal);
}

export type OrcamentoParaSalvar = {
  nome: string;
  pedido: string;
  markdown: string;
  itens: ItemOrcamento[];
  obrasReferencia: { id: string; similaridade: number }[];
};

/** Grava o rascunho na API (POST /orcamentos) e devolve o id criado. */
export async function salvarOrcamento(empresa: string, o: OrcamentoParaSalvar): Promise<string> {
  const { id } = await chamarApi<{ id: string }>(empresa, "/orcamentos", "POST", {
    titulo: o.nome,
    pedido_texto: o.pedido,
    pedido_md: o.markdown,
    referencias: o.obrasReferencia.map((r) => ({ obra_id: Number(r.id), similaridade: r.similaridade })),
    itens: o.itens.map((i) => ({
      descricao: i.descricao,
      unidade: i.unidade,
      quantidade: Number(i.quantidade.toFixed(4)),
      custo_unitario: i.custoUnitario === null ? null : Number(i.custoUnitario.toFixed(4)),
      estatistica_quantidade: i.estatisticaQuantidade,
      estatistica_custo: i.custoUnitario === null ? null : i.estatisticaCusto,
      ajustado: i.ajustado,
      n_obras: i.n,
      origens: [...new Set(i.origens.flatMap((og) => (og.itemId ? [Number(og.itemId)] : [])))],
    })),
  });
  return id;
}
