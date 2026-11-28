import { ACERVO } from "@/lib/acervo-demo";
import { salvarOrcamentoLocal } from "@/lib/armazenamento";
import { extrairChaves, gerarMarkdown, lacunasDoPedido } from "@/lib/extracao";
import { ranquear, temChaveComparavel } from "@/lib/ranking";
import type { Obra, Orcamento, ResultadoPlanejamento } from "@/lib/tipos";

// Fachada de dados do front. Hoje executa o fluxo localmente sobre o acervo fictício;
// cada função tem a assinatura da rota da API que vai substituí-la
// (POST /planejamentos, GET /obras/{id}, POST /orcamentos).

export class ErroPedido extends Error {
  constructor(
    message: string,
    public readonly lacunas: string[] = [],
  ) {
    super(message);
    this.name = "ErroPedido";
  }
}

export const FORMATOS_ACEITOS = [".txt", ".md", ".pdf"];
export const TAMANHO_MAXIMO = 5 * 1024 * 1024;

/** Lê o arquivo anexado ao pedido (M6). PDF depende da API e é recusado com aviso claro. */
export async function lerArquivoDoPedido(arquivo: File): Promise<string> {
  const nome = arquivo.name.toLowerCase();
  const ext = nome.slice(nome.lastIndexOf("."));
  if (!FORMATOS_ACEITOS.includes(ext)) {
    throw new ErroPedido(
      `Formato ${ext || "desconhecido"} não aceito. Envie PDF com texto selecionável, MD ou TXT.`,
    );
  }
  if (arquivo.size > TAMANHO_MAXIMO) {
    throw new ErroPedido("Arquivo maior que 5 MB. Envie um arquivo menor ou cole o texto.");
  }
  if (ext === ".pdf") {
    throw new ErroPedido(
      "A leitura de PDF é feita pela API, que ainda não está ligada nesta demonstração. Envie MD ou TXT, ou cole o texto do pedido.",
    );
  }
  const texto = (await arquivo.text()).trim();
  if (!texto) throw new ErroPedido("O arquivo está vazio.");
  return texto;
}

export async function planejar(pedido: string): Promise<ResultadoPlanejamento> {
  const inicio = performance.now();
  const texto = pedido.trim();
  if (!texto) throw new ErroPedido("Descreva o pedido ou anexe um arquivo.");

  const extracao = extrairChaves(texto);
  const lacunas = lacunasDoPedido(extracao.chaves);
  if (!extracao.chaves.tipologia) {
    throw new ErroPedido(
      "Não identifiquei a tipologia da obra. Informe, por exemplo, \"armazém graneleiro\" ou \"silo metálico\".",
      lacunas,
    );
  }
  if (!temChaveComparavel(extracao.chaves)) {
    throw new ErroPedido(
      "O pedido não traz medidas para comparar. Informe área, capacidade, dimensões, UF ou tipo de fundação.",
      lacunas,
    );
  }

  await new Promise((r) => setTimeout(r, 450)); // latência aproximada da API
  const semelhantes = ranquear(extracao.chaves, ACERVO);

  return {
    pedido: texto,
    chaves: extracao.chaves,
    markdown: gerarMarkdown(extracao),
    lacunas,
    semelhantes,
    tempoMs: Math.round(performance.now() - inicio),
  };
}

export function listarObras(): Obra[] {
  return ACERVO;
}

export function obterObra(id: string): Obra | null {
  return ACERVO.find((o) => o.id === id) ?? null;
}

export async function salvarOrcamento(orcamento: Orcamento): Promise<Orcamento> {
  salvarOrcamentoLocal(orcamento);
  return orcamento;
}
