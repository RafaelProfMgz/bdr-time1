import { cnpjValido, EMAIL, UFS } from "./fornecedor";
import { fonteDoCampo, prefixo, type LinhaDoLote, type Mensagem, type StatusLinha } from "./importacao/lote";
import { normalizarCabecalho, type CampoImportavel } from "./importacao/mapeamento";
import type { CelulaLida } from "./importacao/planilha";

export const TIPO_FORNECEDOR = "fornecedor";
export const ACOES_DUPLICADO = ["ignorar", "atualizar"] as const;
export type AcaoDuplicado = (typeof ACOES_DUPLICADO)[number];

type CampoTexto = "razao_social" | "nome_fantasia" | "cnpj" | "contato" | "email" | "telefone" | "cidade" | "uf";
export type FornecedorDaPlanilha = Record<CampoTexto, string | null> & { ativo: boolean | null };
export type CampoFornecedor = keyof FornecedorDaPlanilha;
export type FornecedorExistente = Record<CampoTexto, string | null> & { id: string; razao_social: string; ativo: boolean; versao: string };

export const CAMPOS_FORNECEDOR: (CampoImportavel & { campo: CampoFornecedor })[] = [
  { campo: "razao_social", rotulo: "Razão social", obrigatorio: true, sinonimos: ["nome da empresa", "empresa", "fornecedor", "razao", "nome"] },
  { campo: "nome_fantasia", rotulo: "Nome fantasia", obrigatorio: false, sinonimos: ["fantasia"] },
  { campo: "cnpj", rotulo: "CNPJ", obrigatorio: false, sinonimos: ["cnpj do fornecedor", "documento"] },
  { campo: "contato", rotulo: "Contato", obrigatorio: false, sinonimos: ["responsavel", "vendedor", "nome do contato"] },
  { campo: "email", rotulo: "E-mail", obrigatorio: false, sinonimos: ["e mail", "email do contato"] },
  { campo: "telefone", rotulo: "Telefone", obrigatorio: false, sinonimos: ["fone", "celular", "whatsapp", "tel"] },
  { campo: "cidade", rotulo: "Cidade", obrigatorio: false, sinonimos: ["municipio"] },
  { campo: "uf", rotulo: "UF", obrigatorio: false, sinonimos: ["estado"] },
  { campo: "ativo", rotulo: "Ativo", obrigatorio: false, sinonimos: ["situacao ativo"] },
];

const NOME: Record<CampoFornecedor, string> = {
  razao_social: "razão social", nome_fantasia: "nome fantasia", cnpj: "CNPJ", contato: "contato", email: "e-mail",
  telefone: "telefone", cidade: "cidade", uf: "UF", ativo: "ativo",
};
const MAXIMO: Record<CampoTexto, number> = {
  razao_social: 200, nome_fantasia: 200, cnpj: 14, contato: 120, email: 320, telefone: 30, cidade: 120, uf: 2,
};
const VERDADEIROS = new Set(["sim", "s", "ativo", "verdadeiro", "true", "1"]);
const FALSOS = new Set(["nao", "n", "inativo", "falso", "false", "0"]);
const SUFIXOS = /\b(ltda|me|epp|eireli|mei|sa|s a|cia)\b/g;
const CIENTIFICO = /^[0-9]+([.,][0-9]+)?[eE][+-]?[0-9]+$/;

/** Nome para comparar fornecedores sem CNPJ: sem acento, pontuação e sufixos societários. Semelhança não é prova. */
export const nomeComparavel = (nome: string) => normalizarCabecalho(nome).replace(SUFIXOS, " ").replace(/\s+/g, " ").trim();

class Leitor {
  readonly mensagens: Mensagem[] = [];

  constructor(private readonly numero: number) {}

  erro(campo: CampoFornecedor | null, texto: string) {
    this.mensagens.push({ nivel: "erro", campo, mensagem: `${prefixo(this.numero)} ${texto}` });
  }

  alerta(campo: CampoFornecedor | null, texto: string) {
    this.mensagens.push({ nivel: "alerta", campo, mensagem: `${prefixo(this.numero)} ${texto}` });
  }

  /** Texto da célula, sem espaços nas pontas; fórmula sem valor e erro de célula ficam ausentes, com alerta. */
  texto(campo: CampoFornecedor, celula: CelulaLida | null): string | null {
    if (!celula) return null;
    if (celula.tipo === "formula_sem_valor") {
      this.alerta(campo, `${NOME[campo]} é uma fórmula sem valor calculado (${celula.texto}); digite o valor.`);
      return null;
    }
    if (celula.tipo === "erro") {
      this.alerta(campo, `${NOME[campo]} tem erro na célula (${celula.texto}); corrija o valor.`);
      return null;
    }
    const texto = celula.texto.trim();
    if (celula.tipo === "data") this.alerta(campo, `${NOME[campo]} veio como data (${texto}); confira o valor.`);
    return texto === "" ? null : texto;
  }

  limitado(campo: CampoTexto, celula: CelulaLida | null) {
    const texto = this.texto(campo, celula);
    const tamanho = texto === null ? 0 : [...texto].length;
    if (tamanho > MAXIMO[campo]) this.erro(campo, `${NOME[campo]} tem ${tamanho} caracteres; o máximo é ${MAXIMO[campo]}.`);
    return texto;
  }

  cnpj(celula: CelulaLida | null): string | null {
    if (celula?.tipo === "numero") {
      if (!Number.isSafeInteger(celula.numero) || celula.numero < 0) {
        this.erro("cnpj", `o CNPJ veio como número e perdeu precisão (${celula.texto}); digite o CNPJ como texto.`);
        return null;
      }
      if (celula.texto.length < 14) {
        this.erro("cnpj", `o CNPJ veio como número com ${celula.texto.length} dígitos e pode ter perdido zeros à esquerda; `
          + "digite os 14 dígitos como texto.");
        return celula.texto;
      }
      this.alerta("cnpj", "o CNPJ veio como número; confira se está completo.");
    }
    const texto = this.texto("cnpj", celula);
    if (texto === null) return null;
    if (celula?.tipo === "data" || celula?.tipo === "booleano") {
      this.erro("cnpj", "CNPJ inválido: confira o valor.");
      return null;
    }
    if (CIENTIFICO.test(texto)) {
      this.erro("cnpj", `o CNPJ está em notação científica (${texto}) e perdeu dígitos; digite o CNPJ como texto.`);
      return null;
    }
    if (/[^0-9./\-\s]/.test(texto)) {
      this.erro("cnpj", "o CNPJ deve ter só números (pontos, barra e traço são aceitos).");
      return null;
    }
    const digitos = texto.replace(/[^0-9]/g, "");
    if (digitos.length !== 14) this.erro("cnpj", `o CNPJ deve ter 14 dígitos; tem ${digitos.length}.`);
    else if (!cnpjValido(digitos)) this.erro("cnpj", "CNPJ inválido: confira os dígitos.");
    return digitos;
  }

  telefone(celula: CelulaLida | null) {
    if (celula?.tipo === "numero") this.alerta("telefone", "o telefone veio como número; confira se não perdeu zeros ou o DDD.");
    return this.limitado("telefone", celula);
  }

  email(celula: CelulaLida | null) {
    const email = this.limitado("email", celula);
    if (email !== null && !EMAIL.test(email)) this.erro("email", `e-mail inválido (${email}).`);
    return email;
  }

  uf(celula: CelulaLida | null) {
    const uf = this.texto("uf", celula)?.toUpperCase() ?? null;
    if (uf !== null && !(UFS as readonly string[]).includes(uf)) this.erro("uf", `UF "${uf}" não é uma sigla válida.`);
    return uf;
  }

  ativo(celula: CelulaLida | null): boolean | null {
    if (celula?.tipo === "booleano") return celula.valor;
    const texto = this.texto("ativo", celula);
    if (texto === null) return null;
    const normalizado = normalizarCabecalho(texto);
    if (VERDADEIROS.has(normalizado)) return true;
    if (FALSOS.has(normalizado)) return false;
    this.erro("ativo", `ativo deve ser "sim" ou "não" (veio "${texto}").`);
    return null;
  }
}

/** Valores interpretados da linha (com as edições) e as mensagens de erro e alerta. Ausente é `null`, nunca presumido. */
export function interpretarFornecedor(linha: Pick<LinhaDoLote, "numero" | "celulas" | "edicoes">) {
  const leitor = new Leitor(linha.numero);
  const de = (campo: CampoFornecedor) => fonteDoCampo(linha, campo);
  const razao = leitor.limitado("razao_social", de("razao_social"));
  if (razao === null) leitor.erro("razao_social", "razão social não informada.");
  const valores: FornecedorDaPlanilha = {
    razao_social: razao,
    nome_fantasia: leitor.limitado("nome_fantasia", de("nome_fantasia")),
    cnpj: leitor.cnpj(de("cnpj")),
    contato: leitor.limitado("contato", de("contato")),
    email: leitor.email(de("email")),
    telefone: leitor.telefone(de("telefone")),
    cidade: leitor.limitado("cidade", de("cidade")),
    uf: leitor.uf(de("uf")),
    ativo: leitor.ativo(de("ativo")),
  };
  return { valores, mensagens: leitor.mensagens };
}

/** Campos da planilha que mudariam o cadastro existente. Vazio na planilha nunca apaga o que já está cadastrado. */
export function camposAlterados(valores: FornecedorDaPlanilha, existente: FornecedorExistente): CampoFornecedor[] {
  return CAMPOS_FORNECEDOR.map(({ campo }) => campo).filter((campo) => valores[campo] !== null && valores[campo] !== existente[campo]);
}

export interface LinhaAvaliada {
  linha: LinhaDoLote;
  valores: FornecedorDaPlanilha;
  mensagens: Mensagem[];
  status: StatusLinha;
  /** Impede a confirmação: erro, ou CNPJ já cadastrado sem a escolha entre ignorar e atualizar. */
  pendente: boolean;
  existente: FornecedorExistente | null;
  alteracoes: CampoFornecedor[];
}

/** Classifica as linhas contra o próprio arquivo e o cadastro da empresa (duplicados por CNPJ, nomes parecidos). */
export function avaliarLinhas(linhas: LinhaDoLote[], existentes: FornecedorExistente[]): LinhaAvaliada[] {
  const porCnpj = new Map(existentes.filter((f) => f.cnpj).map((f) => [f.cnpj!, f]));
  const porNome = new Map<string, FornecedorExistente>();
  for (const f of existentes) {
    for (const nome of [f.razao_social, f.nome_fantasia]) {
      const chave = nome ? nomeComparavel(nome) : "";
      if (chave && !porNome.has(chave)) porNome.set(chave, f);
    }
  }
  const cnpjs = new Map<string, number>();
  const nomes = new Map<string, number>();
  return [...linhas].sort((a, b) => a.numero - b.numero).map((linha) => {
    const { valores, mensagens } = interpretarFornecedor(linha);
    const prefixado = (nivel: Mensagem["nivel"], campo: CampoFornecedor | null, texto: string) =>
      mensagens.push({ nivel, campo, mensagem: `${prefixo(linha.numero)} ${texto}` });
    if (linha.excluida) {
      return { linha, valores, mensagens, status: "excluida", pendente: false, existente: null, alteracoes: [] };
    }
    const cnpjOk = valores.cnpj !== null && !mensagens.some((m) => m.campo === "cnpj" && m.nivel === "erro");
    const existente = cnpjOk ? porCnpj.get(valores.cnpj!) ?? null : null;
    if (cnpjOk) {
      const anterior = cnpjs.get(valores.cnpj!);
      if (anterior !== undefined) prefixado("erro", "cnpj", `CNPJ repetido na linha ${anterior} do arquivo; corrija ou exclua uma das linhas.`);
      else cnpjs.set(valores.cnpj!, linha.numero);
    }
    if (valores.razao_social !== null) {
      const nome = nomeComparavel(valores.razao_social);
      const parecido = nome ? porNome.get(nome) : undefined;
      if (parecido && parecido !== existente && (!cnpjOk || !parecido.cnpj)) {
        prefixado("alerta", "razao_social", `já existe o fornecedor "${parecido.razao_social}" com nome parecido; confira se não é o mesmo.`);
      }
      const anterior = nome ? nomes.get(nome) : undefined;
      if (anterior !== undefined && !cnpjOk) {
        prefixado("alerta", "razao_social", `nome parecido com o da linha ${anterior} do arquivo; confira se não é o mesmo fornecedor.`);
      }
      if (nome && anterior === undefined) nomes.set(nome, linha.numero);
    }
    if (existente) {
      prefixado("alerta", "cnpj", `o CNPJ já está cadastrado em "${existente.razao_social}": escolha ignorar a linha ou atualizar o cadastro.`);
    }
    const erro = mensagens.some((m) => m.nivel === "erro");
    const status: StatusLinha = erro ? "erro" : existente ? "duplicado" : mensagens.length ? "alerta" : "novo";
    const escolhida = (ACOES_DUPLICADO as readonly (string | null)[]).includes(linha.acao);
    return {
      linha, valores, mensagens, status, existente,
      pendente: erro || (status === "duplicado" && !escolhida),
      alteracoes: existente ? camposAlterados(valores, existente) : [],
    };
  });
}
