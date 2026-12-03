import { decimaisIguais, decimalLegado } from "./decimal";

export type AcaoRevisao = "aprovar" | "corrigir" | "rejeitar";
export type CampoCorrigivel = "descricao" | "unidade" | "preco_unitario" | "centro_custo_codigo";

export const CAMPOS_CORRIGIVEIS: readonly CampoCorrigivel[] = ["descricao", "unidade", "preco_unitario", "centro_custo_codigo"];

const STATUS_DA_ACAO: Record<AcaoRevisao, string> = { aprovar: "aprovado", corrigir: "corrigido", rejeitar: "rejeitado" };

export type PrecoAtual = Record<CampoCorrigivel, string | null> & { id: string; status: string };

export interface Revisao {
  acao: AcaoRevisao;
  justificativa?: string | null;
  correcao?: Partial<Record<CampoCorrigivel, string | null>> | null;
}

export interface PlanoRevisao {
  acao: AcaoRevisao;
  justificativa: string | null;
  status: string;
  mudancas: Partial<Record<CampoCorrigivel, string>>;
  antes: Record<string, string | null>;
  depois: Record<string, string | null>;
}

const BORDA = new Set([" ", ".", ":"]);

/** Tira espaço, ponto e dois-pontos das pontas sem regex: `[ .:]+$` é quadrático com muitos deles no meio do texto. */
function apararBordas(texto: string) {
  let inicio = 0;
  let fim = texto.length;
  while (inicio < fim && BORDA.has(texto[inicio])) inicio++;
  while (fim > inicio && BORDA.has(texto[fim - 1])) fim--;
  return texto.slice(inicio, fim);
}

export function normalizarTexto(texto: string) {
  const semAcento = texto.normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
  return apararBordas(semAcento.toLowerCase().replace(/[\s\x1c-\x1f]+/g, " "));
}

function igual(campo: CampoCorrigivel, atual: string | null, novo: string) {
  return campo === "preco_unitario" && atual !== null ? decimaisIguais(atual, novo) : atual === novo;
}

export function planejarRevisao(atual: PrecoAtual, revisao: Revisao): { plano: PlanoRevisao } | { erro: string } {
  const justificativa = revisao.justificativa || null;
  if (revisao.acao !== "aprovar" && !justificativa) return { erro: "Informe a justificativa para corrigir ou rejeitar." };

  const mudancas: PlanoRevisao["mudancas"] = {};
  if (revisao.acao === "corrigir") {
    for (const campo of CAMPOS_CORRIGIVEIS) {
      const novo = revisao.correcao?.[campo];
      if (novo !== undefined && novo !== null && !igual(campo, atual[campo], novo)) {
        mudancas[campo] = campo === "preco_unitario" ? decimalLegado(novo) : novo;
      }
    }
    if (!Object.keys(mudancas).length) return { erro: "Informe ao menos um valor diferente do atual para corrigir." };
  }

  const status = STATUS_DA_ACAO[revisao.acao];
  const campos = Object.keys(mudancas) as CampoCorrigivel[];
  return {
    plano: {
      acao: revisao.acao,
      justificativa,
      status,
      mudancas,
      antes: { status: atual.status, ...Object.fromEntries(campos.map((campo) => [campo, atual[campo]])) },
      depois: { revisao: revisao.acao, justificativa, status, ...mudancas },
    },
  };
}
