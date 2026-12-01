import { ApiErro, chamarApi, consultarAcervo, obterArquivo } from "@/lib/api";

export const CAMPOS_FORNECEDOR = [
  "razao_social", "nome_fantasia", "cnpj", "contato", "email", "telefone", "cidade", "uf", "ativo",
] as const;
export type CampoFornecedor = (typeof CAMPOS_FORNECEDOR)[number];
export type Mapeamento = Record<CampoFornecedor, number | null>;
export type Separador = "," | ";";
export type OpcoesDeLeitura = { aba?: string; linha_cabecalho?: number; separador?: Separador };

export const FORMATOS_ACEITOS = ".csv,.xlsx,.xlsm";
export const TAMANHO_MAXIMO = 10 * 1024 * 1024;

/** Resposta de POST /fornecedores/importacoes/leitura: nada é guardado. */
export type LeituraDePlanilha = {
  formato: "csv" | "xlsx" | "xlsm";
  abas: string[];
  aba: string | null;
  separador: Separador | null;
  linha_cabecalho: number;
  cabecalhos: { coluna: number; nome: string | null }[];
  amostra: { numero: number; celulas: (string | null)[] }[];
  total_linhas: number;
  mapeamento: Mapeamento;
  campos: { campo: CampoFornecedor; rotulo: string; obrigatorio: boolean }[];
  alertas: string[];
};

export type StatusDaLinha = "novo" | "duplicado" | "erro" | "alerta" | "excluida";
export type AcaoDuplicado = "ignorar" | "atualizar";
export type FornecedorDaPlanilha = Record<Exclude<CampoFornecedor, "ativo">, string | null> & { ativo: boolean | null };

export type LinhaDaImportacao = {
  numero: number;
  status: StatusDaLinha;
  pendente: boolean;
  excluida: boolean;
  acao: AcaoDuplicado | null;
  original: Record<CampoFornecedor, string | null>;
  valores: FornecedorDaPlanilha;
  editados: CampoFornecedor[];
  mensagens: { nivel: "erro" | "alerta"; campo: CampoFornecedor | null; mensagem: string }[];
  existente: (Omit<FornecedorDaPlanilha, "ativo" | "razao_social"> & { id: string; razao_social: string; ativo: boolean }) | null;
  alteracoes: CampoFornecedor[];
  resultado: "criado" | "atualizado" | "ignorado" | "excluida" | null;
  fornecedor_id: string | null;
};

export type ImportacaoDeFornecedores = {
  id: string;
  estado: "em_revisao" | "confirmado";
  nome_arquivo: string;
  formato: LeituraDePlanilha["formato"];
  sha256: string;
  aba: string | null;
  linha_cabecalho: number;
  separador: Separador | null;
  cabecalhos: (string | null)[];
  mapeamento: Mapeamento;
  alertas: string[];
  total_linhas: number;
  resultado: { criados: number; atualizados: number; ignorados: number; excluidas: number } | null;
  criado_em: string;
  confirmado_em: string | null;
  contagens: { total: number; novos: number; duplicados: number; erros: number; alertas: number; excluidas: number; pendentes: number };
  linhas: LinhaDaImportacao[];
};

export type EdicaoDaLinha = {
  valores?: Partial<Record<CampoFornecedor, string | null>>;
  excluida?: boolean;
  acao?: AcaoDuplicado | null;
};

const BASE = "/fornecedores/importacoes";

function formulario(arquivo: File, opcoes: OpcoesDeLeitura, mapeamento?: Mapeamento) {
  const dados = new FormData();
  dados.append("arquivo", arquivo, arquivo.name);
  if (opcoes.aba !== undefined) dados.append("aba", opcoes.aba);
  if (opcoes.linha_cabecalho !== undefined) dados.append("linha_cabecalho", String(opcoes.linha_cabecalho));
  if (opcoes.separador !== undefined) dados.append("separador", opcoes.separador);
  if (mapeamento) dados.append("mapeamento", JSON.stringify(mapeamento));
  return dados;
}

export function lerPlanilha(empresa: string, arquivo: File, opcoes: OpcoesDeLeitura = {}) {
  return chamarApi<LeituraDePlanilha>(empresa, `${BASE}/leitura`, "POST", formulario(arquivo, opcoes));
}

export function criarImportacao(empresa: string, arquivo: File, opcoes: OpcoesDeLeitura, mapeamento: Mapeamento) {
  return chamarApi<ImportacaoDeFornecedores>(empresa, BASE, "POST", formulario(arquivo, opcoes, mapeamento));
}

export function detalharImportacao(empresa: string, id: string) {
  return consultarAcervo<ImportacaoDeFornecedores>(empresa, `${BASE}/${id}`);
}

export function editarLinha(empresa: string, id: string, numero: number, edicao: EdicaoDaLinha) {
  return chamarApi<ImportacaoDeFornecedores>(empresa, `${BASE}/${id}/linhas/${numero}`, "PATCH", edicao);
}

export function confirmarImportacao(empresa: string, id: string) {
  return chamarApi<ImportacaoDeFornecedores>(empresa, `${BASE}/${id}/confirmar`, "POST");
}

export async function baixarModelo(empresa: string) {
  const arquivo = await obterArquivo(empresa, `${BASE}/modelo`);
  const endereco = URL.createObjectURL(arquivo);
  const ancora = document.createElement("a");
  ancora.href = endereco;
  ancora.download = "modelo-fornecedores.csv";
  document.body.append(ancora);
  ancora.click();
  ancora.remove();
  setTimeout(() => URL.revokeObjectURL(endereco), 1000);
}

/** Mensagens do erro: as linhas de um 409/422 em lista, ou o texto do erro. */
export function mensagensDoErro(erro: unknown): string[] {
  if (erro instanceof ApiErro && Array.isArray(erro.detalhe)) {
    const lista = (erro.detalhe as { msg?: unknown }[]).map((d) => (typeof d?.msg === "string" ? d.msg : null)).filter(Boolean);
    if (lista.length) return lista as string[];
  }
  return [erro instanceof Error ? erro.message : "Não foi possível concluir a operação."];
}
