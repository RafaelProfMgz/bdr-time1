import { chamarApi, consultarAcervo, obterArquivo } from "@/lib/api";
import type { OpcoesDeLeitura, Separador } from "@/lib/importacao";

export type ModoPreco = "referencia" | "fornecedor";
export type CampoPreco =
  | "descricao" | "unidade" | "preco_unitario" | "categoria" | "centro_custo_codigo" | "quantidade" | "referencia"
  | "codigo_insumo" | "fornecedor" | "codigo_no_fornecedor" | "vigente_desde" | "moeda";
export type MapeamentoDePrecos = Partial<Record<CampoPreco, number | null>>;
export type Convencao = "virgula" | "ponto";

export const ROTULO_CATEGORIA: Record<string, string> = {
  material: "Material", mao_de_obra: "Mão de obra", equipamento: "Equipamento", verba: "Verba",
  eletromecanica: "Eletromecânica", servico: "Serviço",
};

/** Resposta de POST /precos/importacoes/leitura: nada é guardado. */
export type LeituraDeTabelaDePrecos = {
  modo: ModoPreco;
  formato: "csv" | "xlsx" | "xlsm";
  abas: string[];
  aba: string | null;
  separador: Separador | null;
  linha_cabecalho: number;
  cabecalhos: { coluna: number; nome: string | null }[];
  amostra: { numero: number; celulas: (string | null)[] }[];
  total_linhas: number;
  mapeamento: MapeamentoDePrecos;
  campos: { campo: CampoPreco; rotulo: string; obrigatorio: boolean }[];
  alertas: string[];
};

export type StatusDaLinha = "novo" | "duplicado" | "erro" | "alerta" | "excluida";
export type AcaoConflito = "manter" | "substituir";

export type ValoresDoPreco = Record<Exclude<CampoPreco, "categoria">, string | null> & { categoria: string | null; categoria_planilha: string | null };

export type LinhaDePreco = {
  numero: number;
  status: StatusDaLinha;
  pendente: boolean;
  excluida: boolean;
  conferir: boolean;
  conferido: boolean;
  acao: AcaoConflito | null;
  justificativa: string | null;
  original: Partial<Record<CampoPreco, string | null>>;
  valores: ValoresDoPreco;
  editados: CampoPreco[];
  mensagens: { nivel: "erro" | "alerta"; campo: CampoPreco | null; mensagem: string }[];
  insumo: { id: string | null; codigo: string | null; descricao: string | null; unidade: string | null; novo: boolean } | null;
  insumo_escolhido: string | null;
  fornecedor: { id: string; razao_social: string } | null;
  fornecedor_escolhido: string | null;
  existente: { id: string; preco: string; vigente_desde: string } | null;
  conflito: boolean;
  resultado: "criado" | "atualizado" | "ignorado" | "excluida" | null;
  preco_id: string | null;
};

export type ParametrosDePrecos = {
  convencao_decimal: Convencao | null;
  moeda: "BRL" | null;
  fornecedor_id: string | null;
  vigente_desde: string | null;
  categorias: Record<string, string>;
};

export type ImportacaoDePrecos = {
  id: string;
  tipo: string;
  modo: ModoPreco;
  estado: "em_revisao" | "confirmado";
  nome_arquivo: string;
  aba: string | null;
  linha_cabecalho: number;
  total_linhas: number;
  alertas: string[];
  resultado: { criados: number; atualizados: number; ignorados: number; excluidas: number } | null;
  parametros: ParametrosDePrecos;
  pendencias_do_lote: { campo: string; mensagem: string }[];
  categorias_destino: string[];
  categorias: { chave: string; valor: string | null; linhas: number; sugestao: string | null; destino: string | null }[];
  fornecedores: { id: string; razao_social: string; cnpj: string | null }[];
  contagens: { total: number; novos: number; duplicados: number; erros: number; alertas: number; excluidas: number; pendentes: number };
  linhas: LinhaDePreco[];
};

export type PedidoDeParametros = Partial<Omit<ParametrosDePrecos, "categorias">> & { categorias?: Record<string, string | null> };
export type EdicaoDaLinhaDePreco = {
  valores?: Partial<Record<CampoPreco, string | null>>;
  excluida?: boolean;
  conferido?: boolean;
  insumo?: string | null;
  fornecedor_id?: string | null;
  acao?: AcaoConflito | null;
  justificativa?: string | null;
};

const BASE = "/precos/importacoes";

function formulario(modo: ModoPreco, arquivo: File, opcoes: OpcoesDeLeitura, mapeamento?: MapeamentoDePrecos) {
  const dados = new FormData();
  dados.append("arquivo", arquivo, arquivo.name);
  dados.append("modo", modo);
  if (opcoes.aba !== undefined) dados.append("aba", opcoes.aba);
  if (opcoes.linha_cabecalho !== undefined) dados.append("linha_cabecalho", String(opcoes.linha_cabecalho));
  if (opcoes.separador !== undefined) dados.append("separador", opcoes.separador);
  if (mapeamento) dados.append("mapeamento", JSON.stringify(mapeamento));
  return dados;
}

export const lerTabela = (empresa: string, modo: ModoPreco, arquivo: File, opcoes: OpcoesDeLeitura = {}) =>
  chamarApi<LeituraDeTabelaDePrecos>(empresa, `${BASE}/leitura`, "POST", formulario(modo, arquivo, opcoes));

export const criarImportacaoDePrecos = (empresa: string, modo: ModoPreco, arquivo: File, opcoes: OpcoesDeLeitura, mapeamento: MapeamentoDePrecos) =>
  chamarApi<ImportacaoDePrecos>(empresa, BASE, "POST", formulario(modo, arquivo, opcoes, mapeamento));

export const detalharImportacaoDePrecos = (empresa: string, id: string) => consultarAcervo<ImportacaoDePrecos>(empresa, `${BASE}/${id}`);

export const definirParametros = (empresa: string, id: string, pedido: PedidoDeParametros) =>
  chamarApi<ImportacaoDePrecos>(empresa, `${BASE}/${id}`, "PATCH", pedido);

export const editarLinhaDePreco = (empresa: string, id: string, numero: number, edicao: EdicaoDaLinhaDePreco) =>
  chamarApi<ImportacaoDePrecos>(empresa, `${BASE}/${id}/linhas/${numero}`, "PATCH", edicao);

export const confirmarImportacaoDePrecos = (empresa: string, id: string) =>
  chamarApi<ImportacaoDePrecos>(empresa, `${BASE}/${id}/confirmar`, "POST");

export async function baixarModeloDePrecos(empresa: string, modo: ModoPreco) {
  const arquivo = await obterArquivo(empresa, `${BASE}/modelo?modo=${modo}`);
  const endereco = URL.createObjectURL(arquivo);
  const ancora = document.createElement("a");
  ancora.href = endereco;
  ancora.download = `modelo-precos-${modo}.csv`;
  document.body.append(ancora);
  ancora.click();
  ancora.remove();
  setTimeout(() => URL.revokeObjectURL(endereco), 1000);
}
