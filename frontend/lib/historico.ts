// Tipos e chamadas do histórico (armazéns, indicadores, custos, quantitativos), fornecedores,
// preços e arquivos. Contrato em docs/api/openapi.json (tag "Histórico"). Números chegam como
// texto (Decimal) e nulo quer dizer "não identificado".

import { chamarApi } from "@/lib/api";

export type StatusRevisao = "pendente" | "aprovado" | "corrigido" | "rejeitado";

export type Origem = {
  documento_id: number;
  nome_arquivo: string;
  aba: string;
  linha: number;
  coluna: number | null;
};

export type ArmazemResumo = {
  id: number;
  obra_id: number | null;
  obra_nome: string | null;
  obra_referencia: string;
  ano: number | null;
  parede: string | null;
  vao: string | null;
  comprimento: string | null;
  projeto: string | null;
  tipo: string | null;
  produto: string | null;
  area: string | null;
  capacidade: string | null;
  tipo_estaca: string | null;
  peso_aco_total: string | null;
  taxa_aco_m2: string | null;
  status: StatusRevisao;
  origem: Origem;
};

export type Parametro = {
  grupo: string | null;
  indicador: string;
  chave: string;
  valor: string | null;
  valor_texto: string | null;
  status: StatusRevisao;
  coluna: number;
};

export type ArmazemDetalhe = ArmazemResumo & { parametros: Parametro[] };

export type Indicador = Omit<Parametro, "coluna"> & { fonte: string; origem: Origem };

export type CustoCentro = {
  ano: number | null;
  familia_codigo: string | null;
  familia: string | null;
  centro_custo_codigo: string | null;
  centro_custo_descricao: string | null;
  orcado: string | null;
  realizado: string | null;
  comprometido: string | null;
  status: StatusRevisao;
  origem: Origem;
};

export type ContagensObra = {
  propostas: number;
  indicadores: number;
  custos: number;
  armazens: number;
  quantitativos: number;
  orcamento: number;
  mc_total: number;
  custo_sienge: number;
};

export type HistoricoObra = {
  obra_id: number;
  indicadores: Indicador[];
  custos: CustoCentro[];
  armazens: ArmazemResumo[];
  contagens: ContagensObra;
  pode_ver_precos: boolean;
};

export type PropostaDaObra = {
  id: number;
  ano: number | null;
  numero: string | null;
  codificacao: string | null;
  cliente: string | null;
  descricao: string | null;
  municipio: string | null;
  uf: string | null;
  solicitacao: string | null;
  entrega: string | null;
  data_fechamento: string | null;
  status_orcamento: string | null;
  revisao: string | null;
  categoria: string | null;
  segmento: string | null;
  tipo: string | null;
  prazo_contratado: string | null;
  orcamentista: string | null;
  area_m2: string | null;
  aco_civil_kg: string | null;
  aco_ca_kg: string | null;
  concreto_m3: string | null;
  pre_moldado_m3: string | null;
  isopainel_m2: string | null;
  venda: string | null;
  custo_direto: string | null;
  observacao: string | null;
  status: StatusRevisao;
  origem: Origem;
};

export type FonteOrcamento = "orcamento" | "mc_total" | "custo_sienge";

export type LinhaOrcamento = {
  id: number;
  nivel: string | null;
  item: string | null;
  codigo_gc: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: string | null;
  custo_unitario: string | null;
  custo_total: string | null;
  material: string | null;
  mao_de_obra: string | null;
  equipamento: string | null;
  verbas: string | null;
  eletromecanica: string | null;
  venda_unitaria: string | null;
  venda_total: string | null;
  memorial_parametro: string | null;
  memorial_unidade: string | null;
  memorial_valor: string | null;
  memorial_texto: string | null;
  status: StatusRevisao;
  origem: Origem;
};

export type PaginaOrcamento = {
  fonte: FonteOrcamento;
  total: number;
  itens: LinhaOrcamento[];
  pode_ver_precos: boolean;
};

export type Quantitativo = {
  id: number;
  unidade_construtiva: string | null;
  etapa: string | null;
  subetapa: string | null;
  nivel: string | null;
  item: string | null;
  descricao: string;
  codigo_gc: string | null;
  unidade: string | null;
  quantidade_orcada: string | null;
  quantidade_projeto: string | null;
  preco_unitario_orcado: string | null;
  valor_orcado: string | null;
  valor_projeto: string | null;
  tipo_desvio: string | null;
  status: StatusRevisao;
  origem: Origem;
};

export type PaginaQuantitativos = { total: number; itens: Quantitativo[]; pode_ver_precos: boolean };

export type FornecedorResumo = {
  id: string;
  razao_social: string;
  nome_fantasia: string | null;
  cnpj: string | null;
  cidade: string | null;
  uf: string | null;
  ativo: boolean;
  n_insumos: number;
  n_arquivos: number;
};

export type PrecoFornecedor = {
  insumo_id: string;
  codigo: string | null;
  descricao: string;
  unidade: string;
  codigo_no_fornecedor: string | null;
  preco: string | null;
  vigente_desde: string;
};

export type FornecedorDetalhe = FornecedorResumo & {
  contato: string | null;
  email: string | null;
  telefone: string | null;
  precos: PrecoFornecedor[];
  pode_ver_precos: boolean;
};

export type PrecoReferencia = {
  id: number | null; // preço da planilha (revisável); nulo no preço de fornecedor
  fonte: "planilha" | "fornecedor";
  categoria: string | null;
  centro_custo_codigo: string | null;
  descricao: string;
  unidade: string | null;
  preco_unitario: string | null;
  quantidade: string | null;
  fornecedor: string | null;
  vigente_desde: string | null;
  status: StatusRevisao | null;
  origem: Origem | null;
  /** Preço histórico importado pela tela de importação: o lote e a linha do arquivo. */
  importacao?: OrigemDaImportacao | null;
};

export type OrigemDaImportacao = { lote_id: string; nome_arquivo: string; aba: string | null; linha: number };

export type PaginaPrecos = { total: number; itens: PrecoReferencia[] };

export type Entidade = "obra" | "fornecedor" | "orcamento" | "controle_proposta" | "armazem_graneleiro";

export type Arquivo = {
  id: number;
  nome_arquivo: string;
  extensao: string | null;
  tamanho_bytes: number | null;
  disciplina: string | null;
  status: string;
  criado_em: string;
};

type ArquivoCriado = { arquivo: Arquivo; upload_url: string | null; ja_existia: boolean };

export const TAMANHO_MAXIMO_ARQUIVO = 500 * 1024 * 1024;

/** Texto numérico da API -> número; nulo continua nulo (não identificado). */
export function num(valor: string | null | undefined): number | null {
  if (valor === null || valor === undefined) return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

export const ROTULO_FONTE: Record<string, string> = {
  quantitativos_globais: "Quantitativos globais",
  historico_geral: "Histórico geral",
  historico_concreto: "Histórico de concreto",
  historico_margens: "Histórico de margens",
  armazens_graneleiros: "Armazéns graneleiros",
};

async function sha256(arquivo: File): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", await arquivo.arrayBuffer());
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Envia um arquivo e vincula à entidade. O arquivo vai direto do navegador ao S3 por URL
 * assinada (nunca passa pela API); o mesmo conteúdo já enviado só ganha o vínculo.
 */
export async function enviarArquivo(
  empresa: string,
  entidade: Entidade,
  entidadeId: string,
  arquivo: File,
  aoProgredir?: (etapa: "preparando" | "enviando" | "confirmando") => void,
): Promise<Arquivo> {
  if (arquivo.size === 0) throw new Error(`${arquivo.name}: arquivo vazio.`);
  if (arquivo.size > TAMANHO_MAXIMO_ARQUIVO) throw new Error(`${arquivo.name}: acima de 500 MB.`);
  aoProgredir?.("preparando");
  const criado = await chamarApi<ArquivoCriado>(empresa, "/arquivos", "POST", {
    nome_arquivo: arquivo.name,
    tamanho_bytes: arquivo.size,
    sha256: await sha256(arquivo),
    content_type: arquivo.type || null,
    entidade,
    entidade_id: entidadeId,
  });
  if (!criado.upload_url) return criado.arquivo;

  aoProgredir?.("enviando");
  let resposta: Response;
  try {
    resposta = await fetch(criado.upload_url, {
      method: "PUT",
      body: arquivo,
      headers: arquivo.type ? { "Content-Type": arquivo.type } : undefined,
    });
  } catch {
    throw new Error(`${arquivo.name}: não foi possível enviar ao armazenamento.`);
  }
  if (!resposta.ok) throw new Error(`${arquivo.name}: o armazenamento recusou o envio.`);

  aoProgredir?.("confirmando");
  return chamarApi<Arquivo>(empresa, `/arquivos/${criado.arquivo.id}/confirmar`, "POST", {});
}

/** Minúsculas e sem acento, para busca local. */
export function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
}

export function formatarCnpj(cnpj: string | null): string | null {
  if (!cnpj) return null;
  const d = cnpj.replace(/\D/g, "");
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : cnpj;
}

export type CelulaOrigem = { coluna: number; cabecalho: string | null; valor: string | number | boolean | null };

export type RevisaoRegistrada = {
  acao: string;
  usuario: string | null;
  em: string;
  justificativa: string | null;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
};

export type PrecoDetalhe = PrecoReferencia & {
  revisado_por: string | null;
  revisado_em: string | null;
  linha_planilha: CelulaOrigem[];
  revisoes: RevisaoRegistrada[];
};

export type CorrecaoPreco = {
  descricao?: string;
  unidade?: string;
  preco_unitario?: string;
  centro_custo_codigo?: string;
};

export function revisarPreco(
  empresa: string,
  id: number,
  acao: "aprovar" | "corrigir" | "rejeitar",
  justificativa: string | null,
  correcao: CorrecaoPreco | null,
): Promise<PrecoDetalhe> {
  return chamarApi<PrecoDetalhe>(empresa, `/precos/${id}/revisao`, "POST", { acao, justificativa, correcao });
}

export type NovoFornecedor = {
  razao_social: string;
  nome_fantasia?: string | null;
  cnpj?: string | null;
  contato?: string | null;
  email?: string | null;
  telefone?: string | null;
  cidade?: string | null;
  uf?: string | null;
};

export function criarFornecedor(empresa: string, dados: NovoFornecedor): Promise<FornecedorResumo> {
  return chamarApi<FornecedorResumo>(empresa, "/fornecedores", "POST", dados);
}

export const UFS = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB",
  "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;

/** Dígitos verificadores do CNPJ (a API confere de novo). */
export function cnpjValido(texto: string): boolean {
  const d = texto.replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const digito = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((t, p, i) => t + Number(d[i]) * p, 0);
    return soma % 11 < 2 ? 0 : 11 - (soma % 11);
  };
  return digito(12) === Number(d[12]) && digito(13) === Number(d[13]);
}
