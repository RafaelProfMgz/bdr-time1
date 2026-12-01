import { decimaisIguais, decimalLegado } from "./decimal";
import { escaladoParaTexto, lerDecimalExato } from "./decimal-exato";
import { fonteDoCampo, prefixo, type LinhaDoLote, type Mensagem, type StatusLinha } from "./importacao/lote";
import { normalizarCabecalho, type CampoImportavel } from "./importacao/mapeamento";
import type { CelulaLida } from "./importacao/planilha";

export const MODOS_PRECO = ["referencia", "fornecedor"] as const;
export type ModoPreco = (typeof MODOS_PRECO)[number];
export const TIPO_DO_MODO: Record<ModoPreco, string> = { referencia: "preco_referencia", fornecedor: "preco_fornecedor" };
export const modoDoTipo = (tipo: string): ModoPreco | undefined =>
  MODOS_PRECO.find((modo) => TIPO_DO_MODO[modo] === tipo);

export const CONVENCOES = ["virgula", "ponto"] as const;
export type Convencao = (typeof CONVENCOES)[number];
export const ACOES_CONFLITO = ["manter", "substituir"] as const;
export type AcaoConflito = (typeof ACOES_CONFLITO)[number];

/** Categorias aceitas por destino: o histórico e o catálogo de insumos não usam as mesmas. */
export const CATEGORIAS_DESTINO: Record<ModoPreco, readonly string[]> = {
  referencia: ["material", "mao_de_obra", "equipamento", "verba", "eletromecanica"],
  fornecedor: ["material", "equipamento", "servico"],
};

/** Precisão do destino: `numeric(18,4)` no histórico e `numeric(16,4)` no preço de fornecedor. */
export const CASAS_PRECO = 4;
const INTEIROS_PRECO: Record<ModoPreco, number> = { referencia: 14, fornecedor: 12 };
const INTEIROS_QUANTIDADE = 14;

export type CampoPreco =
  | "descricao" | "unidade" | "preco_unitario" | "categoria" | "centro_custo_codigo" | "quantidade" | "referencia"
  | "codigo_insumo" | "fornecedor" | "codigo_no_fornecedor" | "vigente_desde" | "moeda";

const campo = (nome: CampoPreco, rotulo: string, obrigatorio: boolean, sinonimos: string[]) =>
  ({ campo: nome, rotulo, obrigatorio, sinonimos }) as CampoImportavel & { campo: CampoPreco };

const DESCRICAO = (obrigatorio: boolean) =>
  campo("descricao", "Descrição", obrigatorio, ["descricao do item", "item", "insumo", "material", "servico", "discriminacao"]);
const UNIDADE = campo("unidade", "Unidade", true, ["un", "und", "unid", "unidade de medida"]);
const PRECO = campo("preco_unitario", "Preço unitário", true,
  ["valor unitario", "preco", "valor", "custo unitario", "preco unit", "vl unitario", "valor unit", "preco unitario r"]);
const CATEGORIA = campo("categoria", "Categoria", false, ["grupo", "tipo de insumo", "classe"]);
const MOEDA = campo("moeda", "Moeda", false, []);

export const CAMPOS_PRECO: Record<ModoPreco, (CampoImportavel & { campo: CampoPreco })[]> = {
  referencia: [
    DESCRICAO(true), UNIDADE, PRECO, CATEGORIA,
    campo("centro_custo_codigo", "Centro de custo", false, ["cc", "codigo do centro de custo", "centro custo"]),
    campo("quantidade", "Quantidade", false, ["qtd", "qtde", "quant"]),
    campo("referencia", "Referência", false, ["obra", "fonte", "orcamento"]),
    MOEDA,
  ],
  fornecedor: [
    campo("codigo_insumo", "Código do insumo", false, ["codigo", "cod", "codigo interno", "cod insumo"]),
    DESCRICAO(false), UNIDADE, PRECO, CATEGORIA,
    campo("fornecedor", "Fornecedor", false, ["cnpj do fornecedor", "cnpj", "razao social"]),
    campo("codigo_no_fornecedor", "Código no fornecedor", false, ["codigo do fornecedor", "ref fornecedor", "sku", "referencia"]),
    campo("vigente_desde", "Vigente desde", false, ["vigencia", "data", "data da tabela", "valido desde", "inicio da vigencia"]),
    MOEDA,
  ],
};

const NOME: Record<CampoPreco, string> = {
  descricao: "descrição", unidade: "unidade", preco_unitario: "preço unitário", categoria: "categoria",
  centro_custo_codigo: "centro de custo", quantidade: "quantidade", referencia: "referência", codigo_insumo: "código do insumo",
  fornecedor: "fornecedor", codigo_no_fornecedor: "código no fornecedor", vigente_desde: "vigência", moeda: "moeda",
};
const MAXIMO: Partial<Record<CampoPreco, number>> = {
  descricao: 2000, unidade: 20, centro_custo_codigo: 20, referencia: 255, codigo_insumo: 40, codigo_no_fornecedor: 60,
};
const MAXIMO_DESCRICAO_INSUMO = 255;

/** Escolhas do revisor para o lote inteiro. Ausente é `null`: nada é presumido. */
export interface ParametrosPreco {
  convencao_decimal: Convencao | null;
  moeda: "BRL" | null;
  fornecedor_id: string | null;
  vigente_desde: string | null;
  /** Valor da planilha (normalizado; "" para vazio) -> categoria do destino, confirmado pelo revisor. */
  categorias: Record<string, string>;
}

/** Decisões do revisor na linha, além das correções de valor. */
export interface DecisoesPreco {
  conferido: boolean;
  /** Insumo associado à linha ou "novo" (aprovação explícita de um insumo novo). */
  insumo: string | null;
  fornecedor_id: string | null;
  justificativa: string | null;
}

const texto = (valor: unknown) => typeof valor === "string" && valor.trim() !== "" ? valor.trim() : null;

export function lerParametros(bruto: Record<string, unknown> | undefined): ParametrosPreco {
  const categorias = bruto?.categorias;
  return {
    convencao_decimal: (CONVENCOES as readonly unknown[]).includes(bruto?.convencao_decimal) ? bruto!.convencao_decimal as Convencao : null,
    moeda: bruto?.moeda === "BRL" ? "BRL" : null,
    fornecedor_id: texto(bruto?.fornecedor_id),
    vigente_desde: texto(bruto?.vigente_desde),
    categorias: categorias && typeof categorias === "object" && !Array.isArray(categorias)
      ? Object.fromEntries(Object.entries(categorias).filter((par): par is [string, string] => typeof par[1] === "string"))
      : {},
  };
}

export function lerDecisoes(bruto: Record<string, unknown> | undefined): DecisoesPreco {
  return {
    conferido: bruto?.conferido === true,
    insumo: texto(bruto?.insumo),
    fornecedor_id: texto(bruto?.fornecedor_id),
    justificativa: texto(bruto?.justificativa),
  };
}

/** Chave da categoria como aparece na planilha: sem acento, minúscula; "" quando vazia. */
export const chaveDaCategoria = (valor: string | null) => valor === null ? "" : normalizarCabecalho(valor);

/** Categoria do destino com o mesmo nome do valor da planilha, só como sugestão: o revisor confirma. */
export function sugerirCategoria(modo: ModoPreco, chave: string) {
  if (!chave) return null;
  return CATEGORIAS_DESTINO[modo].find((destino) => normalizarCabecalho(destino) === chave) ?? null;
}

export const unidadeComparavel = (unidade: string) => normalizarCabecalho(unidade).replace(/\s+/g, "");

const DATA_BR = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Data `AAAA-MM-DD` válida a partir de `DD/MM/AAAA` ou `AAAA-MM-DD`; `null` quando não é uma data real. */
export function lerData(valor: string): string | null {
  const br = DATA_BR.exec(valor);
  const iso = DATA_ISO.exec(valor);
  const [ano, mes, dia] = br ? [br[3], br[2], br[1]] : iso ? [iso[1], iso[2], iso[3]] : [];
  if (!ano) return null;
  const data = new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia)));
  if (data.getUTCFullYear() !== Number(ano) || data.getUTCMonth() !== Number(mes) - 1 || data.getUTCDate() !== Number(dia)) return null;
  if (Number(ano) < 1900 || Number(ano) > 2999) return null;
  return `${ano}-${mes}-${dia}`;
}

const OUTRAS_MOEDAS = /(US\$|U\$|€|£|\bUSD\b|\bEUR\b|\bGBP\b|^\$)/i;
const MOEDAS_BRL = new Set(["BRL", "R$", "REAL", "REAIS"]);

/** Resultado da leitura de um número decimal: texto canônico (ponto decimal, sem zeros sobrando) ou ausente. */
interface NumeroLido {
  valor: string | null;
  ambiguo: boolean;
}

function canonico(digitos: string): string {
  const { coeficiente, expoente } = lerDecimalExato(digitos);
  if (expoente >= 0) return (coeficiente * 10n ** BigInt(expoente)).toString();
  const texto = escaladoParaTexto(coeficiente, -expoente);
  return texto.includes(".") ? texto.replace(/0+$/, "").replace(/\.$/, "") : texto;
}

class Leitor {
  readonly mensagens: Mensagem[] = [];
  /** Zero explícito ou valor ambíguo: só segue com a conferência do revisor. */
  conferir = false;

  constructor(private readonly numero: number, private readonly convencao: Convencao | null) {}

  erro(campoNome: CampoPreco | null, mensagem: string) {
    this.mensagens.push({ nivel: "erro", campo: campoNome, mensagem: `${prefixo(this.numero)} ${mensagem}` });
  }

  alerta(campoNome: CampoPreco | null, mensagem: string) {
    this.mensagens.push({ nivel: "alerta", campo: campoNome, mensagem: `${prefixo(this.numero)} ${mensagem}` });
  }

  /** Texto da célula; fórmula sem valor e erro de célula ficam ausentes, com erro (não viram zero nem vazio silencioso). */
  texto(nome: CampoPreco, celula: CelulaLida | null): string | null {
    if (!celula) return null;
    if (celula.tipo === "formula_sem_valor") {
      this.erro(nome, `${NOME[nome]} é uma fórmula sem resultado calculado (${celula.texto}); digite o valor.`);
      return null;
    }
    if (celula.tipo === "erro") {
      this.erro(nome, `${NOME[nome]} tem erro na célula (${celula.texto}); corrija o valor.`);
      return null;
    }
    const valor = celula.texto.trim();
    return valor === "" ? null : valor;
  }

  limitado(nome: CampoPreco, celula: CelulaLida | null, maximo = MAXIMO[nome]!) {
    const valor = this.texto(nome, celula);
    const tamanho = valor === null ? 0 : [...valor].length;
    if (tamanho > maximo) this.erro(nome, `${NOME[nome]} tem ${tamanho} caracteres; o máximo é ${maximo}.`);
    return valor;
  }

  /** Decimal não negativo na convenção escolhida, sem arredondar: excesso de casas ou de dígitos é erro. */
  decimal(nome: "preco_unitario" | "quantidade", celula: CelulaLida | null, inteirosMaximos: number): NumeroLido {
    const ausente = { valor: null, ambiguo: false };
    if (celula?.tipo === "data" || celula?.tipo === "booleano") {
      this.erro(nome, `${NOME[nome]} veio como ${celula.tipo === "data" ? "data" : "verdadeiro/falso"} (${celula.texto}); digite o número.`);
      return ausente;
    }
    const bruto = this.texto(nome, celula);
    if (bruto === null) return ausente;
    let digitos: string;
    let ambiguo = false;
    if (celula!.tipo === "numero") {
      digitos = canonicoDoNumero(celula!.texto);
    } else {
      const limpo = bruto.replace(/[\s\u00a0]/g, "");
      if (OUTRAS_MOEDAS.test(limpo)) {
        this.erro(nome, `${NOME[nome]} está em outra moeda (${bruto}); nesta versão só valores em reais (BRL), sem conversão.`);
        return ausente;
      }
      const semMoeda = limpo.replace(/^R\$/i, "");
      if (/^[-−]/.test(semMoeda)) {
        this.erro(nome, `${NOME[nome]} negativo (${bruto}); o valor deve ser zero ou maior.`);
        return ausente;
      }
      const lido = this.separadores(nome, semMoeda, bruto);
      if (lido === null) return ausente;
      ({ digitos, ambiguo } = lido);
    }
    if (digitos.startsWith("-")) {
      this.erro(nome, `${NOME[nome]} negativo (${bruto}); o valor deve ser zero ou maior.`);
      return ausente;
    }
    const valor = canonico(digitos);
    const [inteira, fracao = ""] = valor.split(".");
    if (fracao.length > CASAS_PRECO) {
      this.erro(nome, `${NOME[nome]} ${bruto} tem ${fracao.length} casas decimais; o destino guarda ${CASAS_PRECO}. Corrija o valor (nada é arredondado).`);
      return ausente;
    }
    if (inteira.replace(/^0+/, "").length > inteirosMaximos) {
      this.erro(nome, `${NOME[nome]} ${bruto} passa de ${inteirosMaximos} dígitos inteiros, o máximo do destino.`);
      return ausente;
    }
    if (ambiguo) {
      this.conferir = true;
      this.alerta(nome, `${NOME[nome]} "${bruto}" é ambíguo: foi lido como ${valor.replace(".", ",")} pela convenção escolhida. Confira ou corrija.`);
    }
    return { valor, ambiguo };
  }

  private separadores(nome: CampoPreco, valor: string, bruto: string): { digitos: string; ambiguo: boolean } | null {
    if (/^\d+$/.test(valor)) return { digitos: valor, ambiguo: false };
    if (this.convencao === null) {
      this.erro(nome, `escolha a convenção decimal do arquivo (vírgula ou ponto) para ler ${NOME[nome]} "${bruto}".`);
      return null;
    }
    const [decimal, milhar] = this.convencao === "virgula" ? [",", "."] : [".", ","];
    const d = `\\${decimal}`;
    const m = `\\${milhar}`;
    if (new RegExp(`^\\d+${d}\\d+$`).test(valor)) return { digitos: valor.replace(decimal, "."), ambiguo: false };
    const agrupado = new RegExp(`^\\d{1,3}(${m}\\d{3})+(${d}\\d+)?$`).exec(valor);
    if (agrupado) {
      return { digitos: valor.split(milhar).join("").replace(decimal, "."), ambiguo: agrupado[2] === undefined };
    }
    const exemplo = this.convencao === "virgula" ? "1.234,56" : "1,234.56";
    this.erro(nome, `${NOME[nome]} "${bruto}" não segue a convenção escolhida (como ${exemplo}); corrija o valor ou troque a convenção.`);
    return null;
  }

  data(celula: CelulaLida | null): string | null {
    if (celula?.tipo === "numero") {
      this.erro("vigente_desde", `a vigência veio como número (${celula.texto}); formate a célula como data ou digite DD/MM/AAAA.`);
      return null;
    }
    const valor = this.texto("vigente_desde", celula);
    if (valor === null) return null;
    const data = lerData(celula?.tipo === "data" ? valor.slice(0, 10) : valor);
    if (data === null) this.erro("vigente_desde", `vigência "${valor}" não é uma data válida; use DD/MM/AAAA.`);
    return data;
  }

  moeda(celula: CelulaLida | null) {
    const valor = this.texto("moeda", celula);
    if (valor !== null && !MOEDAS_BRL.has(valor.toUpperCase())) {
      this.erro("moeda", `moeda "${valor}": nesta versão só tabelas em reais (BRL), sem conversão.`);
    }
    return valor;
  }
}

function canonicoDoNumero(texto: string) {
  const { coeficiente, expoente } = lerDecimalExato(texto);
  return expoente >= 0 ? (coeficiente * 10n ** BigInt(expoente)).toString() : escaladoParaTexto(coeficiente, -expoente);
}

export interface ValoresDoPreco {
  descricao: string | null;
  unidade: string | null;
  preco_unitario: string | null;
  /** Categoria do destino, depois do mapeamento confirmado. */
  categoria: string | null;
  categoria_planilha: string | null;
  centro_custo_codigo: string | null;
  quantidade: string | null;
  referencia: string | null;
  codigo_insumo: string | null;
  fornecedor: string | null;
  codigo_no_fornecedor: string | null;
  vigente_desde: string | null;
  moeda: string | null;
}

export interface InsumoDoCatalogo {
  id: string;
  codigo: string | null;
  descricao: string;
  unidade: string;
  categoria: string;
}

export interface FornecedorDoCadastro {
  id: string;
  razao_social: string;
  cnpj: string | null;
}

/** Preço já cadastrado na tabela do fornecedor. `versao` muda a cada alteração do registro. */
export interface VigenciaCadastrada {
  id: string;
  insumo_id: string;
  fornecedor_id: string;
  vigente_desde: string;
  preco: string;
  versao: string;
}

export interface ContextoPreco {
  modo: ModoPreco;
  parametros: ParametrosPreco;
  insumos: InsumoDoCatalogo[];
  fornecedores: FornecedorDoCadastro[];
  vigencias: VigenciaCadastrada[];
}

export interface PrecoAvaliado {
  linha: LinhaDoLote;
  valores: ValoresDoPreco;
  decisoes: DecisoesPreco;
  mensagens: Mensagem[];
  status: StatusLinha;
  pendente: boolean;
  /** Zero explícito ou valor ambíguo que exige a conferência do revisor. */
  conferir: boolean;
  /** Insumo existente associado, ou `novo` quando a linha cria um insumo aprovado pelo revisor. */
  insumo: InsumoDoCatalogo | "novo" | null;
  fornecedor: FornecedorDoCadastro | null;
  /** Preço já cadastrado para o mesmo insumo, fornecedor e vigência. */
  existente: VigenciaCadastrada | null;
  conflito: boolean;
}

/** Valores interpretados da linha (com as edições) e mensagens. Ausente fica `null`; nada é presumido. */
export function interpretarPreco(linha: Pick<LinhaDoLote, "numero" | "celulas" | "edicoes">, modo: ModoPreco, parametros: ParametrosPreco) {
  const leitor = new Leitor(linha.numero, parametros.convencao_decimal);
  const de = (nome: CampoPreco) => fonteDoCampo(linha, nome);
  const categoriaPlanilha = leitor.texto("categoria", de("categoria"));
  const valores: ValoresDoPreco = {
    descricao: leitor.limitado("descricao", de("descricao")),
    unidade: leitor.limitado("unidade", de("unidade")),
    preco_unitario: leitor.decimal("preco_unitario", de("preco_unitario"), INTEIROS_PRECO[modo]).valor,
    categoria: null,
    categoria_planilha: categoriaPlanilha,
    centro_custo_codigo: modo === "referencia" ? leitor.limitado("centro_custo_codigo", de("centro_custo_codigo")) : null,
    quantidade: modo === "referencia" ? leitor.decimal("quantidade", de("quantidade"), INTEIROS_QUANTIDADE).valor : null,
    referencia: modo === "referencia" ? leitor.limitado("referencia", de("referencia")) : null,
    codigo_insumo: modo === "fornecedor" ? leitor.limitado("codigo_insumo", de("codigo_insumo")) : null,
    fornecedor: modo === "fornecedor" ? leitor.texto("fornecedor", de("fornecedor")) : null,
    codigo_no_fornecedor: modo === "fornecedor" ? leitor.limitado("codigo_no_fornecedor", de("codigo_no_fornecedor")) : null,
    vigente_desde: modo === "fornecedor" ? leitor.data(de("vigente_desde")) : null,
    moeda: leitor.moeda(de("moeda")),
  };
  for (const codigo of ["codigo_insumo", "codigo_no_fornecedor"] as const) {
    if (modo === "fornecedor" && de(codigo)?.tipo === "numero") {
      leitor.alerta(codigo, `${NOME[codigo]} veio como número; confira se não perdeu zeros à esquerda.`);
    }
  }
  const precoComErro = leitor.mensagens.some((m) => m.campo === "preco_unitario");
  if (valores.preco_unitario === null && !precoComErro) {
    leitor.erro("preco_unitario", "preço unitário não informado; uma célula vazia não vira zero.");
  } else if (valores.preco_unitario === "0") {
    leitor.conferir = true;
    leitor.alerta("preco_unitario", "preço zero: confira se é mesmo zero antes de aprovar.");
  }
  if (valores.unidade === null && !leitor.mensagens.some((m) => m.campo === "unidade")) {
    leitor.erro("unidade", "unidade não informada; ela é obrigatória para aprovar o preço.");
  }
  return { valores, leitor };
}

export function avaliarPrecos(linhas: LinhaDoLote[], contexto: ContextoPreco): PrecoAvaliado[] {
  const { modo, parametros } = contexto;
  const insumoPorId = new Map(contexto.insumos.map((i) => [i.id, i]));
  const insumoPorCodigo = new Map(contexto.insumos.filter((i) => i.codigo).map((i) => [i.codigo!, i]));
  const fornecedorPorId = new Map(contexto.fornecedores.map((f) => [f.id, f]));
  const fornecedorPorCnpj = new Map(contexto.fornecedores.filter((f) => f.cnpj).map((f) => [f.cnpj!, f]));
  const vistas = new Map<string, number>();

  return [...linhas].sort((a, b) => a.numero - b.numero).map((linha) => {
    const decisoes = lerDecisoes(linha.decisoes);
    const { valores, leitor } = interpretarPreco(linha, modo, parametros);
    const base = { linha, valores, decisoes, insumo: null, fornecedor: null, existente: null, conflito: false };
    if (linha.excluida) {
      return { ...base, mensagens: leitor.mensagens, status: "excluida" as const, pendente: false, conferir: leitor.conferir };
    }
    const categoria = (precisa: boolean) => {
      const chave = chaveDaCategoria(valores.categoria_planilha);
      const destino = Object.hasOwn(parametros.categorias, chave) ? parametros.categorias[chave] : undefined;
      if (destino !== undefined && CATEGORIAS_DESTINO[modo].includes(destino)) {
        valores.categoria = destino;
      } else if (precisa) {
        leitor.erro("categoria", valores.categoria_planilha === null
          ? "categoria não informada: associe uma categoria às linhas sem categoria no mapeamento das categorias."
          : `categoria "${valores.categoria_planilha}" sem correspondência confirmada: confirme o mapeamento das categorias.`);
      }
    };

    let insumo: PrecoAvaliado["insumo"] = null;
    let fornecedor: FornecedorDoCadastro | null = null;
    let existente: VigenciaCadastrada | null = null;
    let conflito = false;
    if (modo === "referencia") {
      categoria(true);
      if (valores.descricao === null && !leitor.mensagens.some((m) => m.campo === "descricao")) {
        leitor.erro("descricao", "descrição do item não informada.");
      }
    } else {
      insumo = resolverInsumo(valores, decisoes, insumoPorId, insumoPorCodigo, leitor);
      if (insumo === "novo") {
        categoria(true);
        if (valores.descricao === null) leitor.erro("descricao", "descrição não informada: ela é obrigatória para o insumo novo.");
        else if ([...valores.descricao].length > MAXIMO_DESCRICAO_INSUMO) {
          leitor.erro("descricao", `descrição tem mais de ${MAXIMO_DESCRICAO_INSUMO} caracteres, o máximo do catálogo de insumos.`);
        }
      } else if (insumo) {
        if (valores.descricao === null) valores.descricao = insumo.descricao;
        else if (normalizarCabecalho(valores.descricao) !== normalizarCabecalho(insumo.descricao)) {
          leitor.alerta("descricao", `a descrição difere da do catálogo ("${insumo.descricao}"); vale a do catálogo.`);
        }
        if (valores.unidade !== null && unidadeComparavel(valores.unidade) !== unidadeComparavel(insumo.unidade)) {
          leitor.erro("unidade", `unidade "${valores.unidade}" diferente da unidade do insumo (${insumo.unidade}); o preço não é convertido. `
            + "Corrija a unidade ou associe outro insumo.");
        }
      }
      fornecedor = resolverFornecedor(valores, decisoes, parametros, fornecedorPorId, fornecedorPorCnpj, leitor);
      if (valores.vigente_desde === null && !leitor.mensagens.some((m) => m.campo === "vigente_desde")) {
        if (parametros.vigente_desde) valores.vigente_desde = parametros.vigente_desde;
        else leitor.erro("vigente_desde", "vigência não informada: preencha a coluna ou informe a data do lote (a data de hoje não é usada).");
      }
      const chaveInsumo = insumo === "novo" ? `novo:${valores.codigo_insumo ?? `linha-${linha.numero}`}` : insumo?.id;
      if (chaveInsumo && fornecedor && valores.vigente_desde) {
        const chave = `${chaveInsumo}|${fornecedor.id}|${valores.vigente_desde}`;
        const anterior = vistas.get(chave);
        if (anterior !== undefined) {
          leitor.erro(null, `mesmo insumo, fornecedor e vigência da linha ${anterior}; corrija ou exclua uma das linhas.`);
        } else {
          vistas.set(chave, linha.numero);
        }
        if (insumo && insumo !== "novo") {
          const insumoId = insumo.id;
          const fornecedorId = fornecedor.id;
          const doPar = contexto.vigencias.filter((v) => v.insumo_id === insumoId && v.fornecedor_id === fornecedorId);
          existente = doPar.find((v) => v.vigente_desde === valores.vigente_desde) ?? null;
          const recente = doPar.reduce<string | null>((maior, v) => (maior === null || v.vigente_desde > maior ? v.vigente_desde : maior), null);
          if (recente && valores.vigente_desde < recente) {
            leitor.alerta("vigente_desde", `vigência anterior à mais recente (${recente}): fica no histórico e não vira o preço atual.`);
          }
          if (existente && valores.preco_unitario !== null) {
            conflito = !decimaisIguais(existente.preco, valores.preco_unitario);
            if (!conflito) {
              leitor.alerta(null, "preço já cadastrado com o mesmo valor e a mesma vigência; a linha será ignorada.");
            } else if (linha.acao === "substituir" && !decisoes.justificativa) {
              leitor.erro(null, "informe a justificativa para substituir o preço já cadastrado.");
            } else if (linha.acao !== "manter" && linha.acao !== "substituir") {
              leitor.alerta(null, `já existe o preço ${decimalLegado(existente.preco)} para a mesma vigência: mantenha o atual ou substitua com justificativa.`);
            }
          }
        }
      }
    }

    const mensagens = leitor.mensagens;
    const erro = mensagens.some((m) => m.nivel === "erro");
    const status: StatusLinha = erro ? "erro" : existente ? "duplicado" : mensagens.length ? "alerta" : "novo";
    const decidido = !conflito || linha.acao === "manter" || (linha.acao === "substituir" && decisoes.justificativa !== null);
    return {
      ...base, insumo, fornecedor, existente, conflito, mensagens, status, conferir: leitor.conferir,
      pendente: erro || (leitor.conferir && !decisoes.conferido) || !decidido,
    };
  });
}

function resolverInsumo(
  valores: ValoresDoPreco, decisoes: DecisoesPreco, porId: Map<string, InsumoDoCatalogo>, porCodigo: Map<string, InsumoDoCatalogo>,
  leitor: Leitor,
): PrecoAvaliado["insumo"] {
  if (decisoes.insumo && decisoes.insumo !== "novo") {
    const escolhido = porId.get(decisoes.insumo);
    if (!escolhido) leitor.erro("codigo_insumo", "o insumo associado não existe mais no catálogo; associe outro.");
    return escolhido ?? null;
  }
  const doCodigo = valores.codigo_insumo !== null ? porCodigo.get(valores.codigo_insumo) : undefined;
  if (doCodigo) return doCodigo;
  if (decisoes.insumo === "novo") return "novo";
  leitor.erro("codigo_insumo", valores.codigo_insumo === null
    ? "sem código do insumo: associe um insumo do catálogo ou aprove um insumo novo."
    : `o código "${valores.codigo_insumo}" não está no catálogo: corrija o código, associe um insumo ou aprove um insumo novo.`);
  return null;
}

function resolverFornecedor(
  valores: ValoresDoPreco, decisoes: DecisoesPreco, parametros: ParametrosPreco, porId: Map<string, FornecedorDoCadastro>,
  porCnpj: Map<string, FornecedorDoCadastro>, leitor: Leitor,
): FornecedorDoCadastro | null {
  const escolhido = decisoes.fornecedor_id ?? (valores.fornecedor === null ? parametros.fornecedor_id : null);
  if (escolhido) {
    const fornecedor = porId.get(escolhido);
    if (!fornecedor) leitor.erro("fornecedor", "o fornecedor escolhido não está cadastrado nesta empresa; escolha outro.");
    return fornecedor ?? null;
  }
  if (valores.fornecedor !== null) {
    const digitos = valores.fornecedor.replace(/\D/g, "");
    const doCnpj = digitos.length === 14 && !/[^0-9./\-\s]/.test(valores.fornecedor) ? porCnpj.get(digitos) : undefined;
    if (doCnpj) return doCnpj;
    leitor.erro("fornecedor", `fornecedor "${valores.fornecedor}" não identificado pelo CNPJ: associe um fornecedor cadastrado `
      + "(fornecedor novo entra pela importação de fornecedores).");
    return null;
  }
  leitor.erro("fornecedor", "fornecedor não informado: escolha o fornecedor do lote ou associe o da linha.");
  return null;
}

/** Pendências do lote inteiro, que não pertencem a uma linha. */
export function pendenciasDoLote(parametros: ParametrosPreco): { campo: string; mensagem: string }[] {
  return parametros.moeda === "BRL" ? [] : [{ campo: "moeda", mensagem: "Confirme que os valores da tabela estão em reais (BRL)." }];
}
