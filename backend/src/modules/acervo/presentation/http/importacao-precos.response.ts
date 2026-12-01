import { ApiProperty, ApiSchema } from "@nestjs/swagger";
import { ACOES_CONFLITO, CAMPOS_PRECO, CATEGORIAS_DESTINO, CONVENCOES, MODOS_PRECO, TIPO_DO_MODO } from "../../domain/importacao-precos";
import { FORMATOS, SEPARADORES } from "../../domain/importacao/planilha";
import { CabecalhoDaPlanilha, ContagensDaImportacao, LinhaDaAmostra, ResultadoDaImportacao } from "./importacao-fornecedores.response";

const CAMPOS = [...new Set(MODOS_PRECO.flatMap((modo) => CAMPOS_PRECO[modo].map(({ campo }) => campo)))];
const CATEGORIAS = [...new Set(MODOS_PRECO.flatMap((modo) => CATEGORIAS_DESTINO[modo]))];
const texto = (descricao?: string) => ApiProperty({ type: String, nullable: true, ...(descricao && { description: descricao }) });
const decimal = (descricao: string) => ApiProperty({ type: String, nullable: true, description: descricao, example: "1234.5600" });
const coluna = () => ApiProperty({ type: "integer", nullable: true, minimum: 0, required: false });

@ApiSchema({ name: "CampoDaImportacaoDePrecos" })
export class CampoDaImportacaoDePrecos {
  @ApiProperty({ enum: CAMPOS }) campo!: string;
  @ApiProperty() rotulo!: string;
  @ApiProperty() obrigatorio!: boolean;
}

@ApiSchema({
  name: "MapeamentoDePrecos",
  description: "Campo -> índice da coluna (a partir de 0); null: não vem do arquivo. Só os campos do modo aparecem",
})
export class MapeamentoDePrecos {
  @coluna() descricao?: number | null;
  @coluna() unidade?: number | null;
  @coluna() preco_unitario?: number | null;
  @coluna() categoria?: number | null;
  @coluna() centro_custo_codigo?: number | null;
  @coluna() quantidade?: number | null;
  @coluna() referencia?: number | null;
  @coluna() codigo_insumo?: number | null;
  @coluna() fornecedor?: number | null;
  @coluna() codigo_no_fornecedor?: number | null;
  @coluna() vigente_desde?: number | null;
  @coluna() moeda?: number | null;
}

@ApiSchema({ name: "LeituraDeTabelaDePrecos" })
export class LeituraDeTabelaDePrecos {
  @ApiProperty({ enum: MODOS_PRECO }) modo!: string;
  @ApiProperty({ enum: FORMATOS }) formato!: string;
  @ApiProperty({ type: [String], description: "Abas do Excel; vazio no CSV" }) abas!: string[];
  @texto("Aba lida; null no CSV") aba!: string | null;
  @ApiProperty({ type: String, enum: SEPARADORES, nullable: true, description: "Separador do CSV; null no Excel" }) separador!: string | null;
  @ApiProperty({ type: "integer", minimum: 1 }) linha_cabecalho!: number;
  @ApiProperty({ type: [CabecalhoDaPlanilha] }) cabecalhos!: CabecalhoDaPlanilha[];
  @ApiProperty({ type: [LinhaDaAmostra], description: "Primeiras linhas de dados, com o texto original das células" })
  amostra!: LinhaDaAmostra[];
  @ApiProperty({ type: "integer" }) total_linhas!: number;
  @ApiProperty({ type: MapeamentoDePrecos, description: "Mapeamento sugerido pelos cabeçalhos" }) mapeamento!: MapeamentoDePrecos;
  @ApiProperty({ type: [CampoDaImportacaoDePrecos] }) campos!: CampoDaImportacaoDePrecos[];
  @ApiProperty({ type: [String] }) alertas!: string[];
}

@ApiSchema({ name: "TextosDoPrecoNaPlanilha", description: "Texto original das células de cada campo do modo; null: vazia ou não mapeada" })
export class TextosDoPrecoNaPlanilha {
  @texto() descricao?: string | null;
  @texto() unidade?: string | null;
  @texto() preco_unitario?: string | null;
  @texto() categoria?: string | null;
  @texto() centro_custo_codigo?: string | null;
  @texto() quantidade?: string | null;
  @texto() referencia?: string | null;
  @texto() codigo_insumo?: string | null;
  @texto() fornecedor?: string | null;
  @texto() codigo_no_fornecedor?: string | null;
  @texto() vigente_desde?: string | null;
  @texto() moeda?: string | null;
}

@ApiSchema({ name: "PrecoDaPlanilha", description: "Valores interpretados (com as edições); null: ausente ou não identificado, nunca zero" })
export class PrecoDaPlanilha {
  @texto() descricao!: string | null;
  @texto() unidade!: string | null;
  @decimal("Decimal com ponto, sem arredondamento") preco_unitario!: string | null;
  @ApiProperty({ type: String, enum: CATEGORIAS, nullable: true, description: "Categoria do destino, depois do mapeamento confirmado" })
  categoria!: string | null;
  @texto("Categoria como está na planilha") categoria_planilha!: string | null;
  @texto() centro_custo_codigo!: string | null;
  @decimal("Decimal com ponto") quantidade!: string | null;
  @texto() referencia!: string | null;
  @texto() codigo_insumo!: string | null;
  @texto("Fornecedor como está na planilha") fornecedor!: string | null;
  @texto("Texto, com os zeros preservados") codigo_no_fornecedor!: string | null;
  @ApiProperty({ type: String, format: "date", nullable: true }) vigente_desde!: string | null;
  @texto() moeda!: string | null;
}

@ApiSchema({ name: "MensagemDaImportacaoDePrecos" })
export class MensagemDaImportacaoDePrecos {
  @ApiProperty({ enum: ["erro", "alerta"] }) nivel!: string;
  @ApiProperty({ type: String, enum: CAMPOS, nullable: true }) campo!: string | null;
  @ApiProperty({ example: "Linha 12: preço unitário não informado; uma célula vazia não vira zero." }) mensagem!: string;
}

@ApiSchema({ name: "InsumoDaLinha", description: "Insumo do catálogo associado à linha, ou o insumo novo aprovado (id null)" })
export class InsumoDaLinha {
  @ApiProperty({ type: String, format: "uuid", nullable: true }) id!: string | null;
  @texto() codigo!: string | null;
  @texto() descricao!: string | null;
  @texto() unidade!: string | null;
  @ApiProperty() novo!: boolean;
}

@ApiSchema({ name: "FornecedorDaLinha" })
export class FornecedorDaLinha {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() razao_social!: string;
}

@ApiSchema({ name: "PrecoJaCadastrado", description: "Preço do mesmo insumo e fornecedor na mesma vigência" })
export class PrecoJaCadastrado {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ example: "12.5000" }) preco!: string;
  @ApiProperty({ type: String, format: "date" }) vigente_desde!: string;
}

@ApiSchema({ name: "LinhaDaImportacaoDePrecos" })
export class LinhaDaImportacaoDePrecos {
  @ApiProperty({ type: "integer", description: "Número da linha na planilha" }) numero!: number;
  @ApiProperty({ enum: ["novo", "duplicado", "erro", "alerta", "excluida"] }) status!: string;
  @ApiProperty({ description: "Impede a confirmação: erro, conferência que falta ou conflito sem decisão" }) pendente!: boolean;
  @ApiProperty() excluida!: boolean;
  @ApiProperty({ description: "Zero explícito ou valor ambíguo: exige conferência" }) conferir!: boolean;
  @ApiProperty() conferido!: boolean;
  @ApiProperty({ type: String, enum: ACOES_CONFLITO, nullable: true }) acao!: string | null;
  @texto() justificativa!: string | null;
  @ApiProperty({ type: TextosDoPrecoNaPlanilha }) original!: TextosDoPrecoNaPlanilha;
  @ApiProperty({ type: PrecoDaPlanilha }) valores!: PrecoDaPlanilha;
  @ApiProperty({ type: "array", items: { type: "string", enum: CAMPOS }, description: "Campos editados na prévia" }) editados!: string[];
  @ApiProperty({ type: [MensagemDaImportacaoDePrecos] }) mensagens!: MensagemDaImportacaoDePrecos[];
  @ApiProperty({ type: InsumoDaLinha, nullable: true }) insumo!: InsumoDaLinha | null;
  @texto("Decisão do revisor: id do insumo ou \"novo\"") insumo_escolhido!: string | null;
  @ApiProperty({ type: FornecedorDaLinha, nullable: true }) fornecedor!: FornecedorDaLinha | null;
  @ApiProperty({ type: String, format: "uuid", nullable: true, description: "Fornecedor associado pelo revisor" }) fornecedor_escolhido!: string | null;
  @ApiProperty({ type: PrecoJaCadastrado, nullable: true }) existente!: PrecoJaCadastrado | null;
  @ApiProperty({ description: "Preço diferente já cadastrado na mesma vigência" }) conflito!: boolean;
  @ApiProperty({ type: String, enum: ["criado", "atualizado", "ignorado", "excluida"], nullable: true }) resultado!: string | null;
  @texto("Preço gravado: id do histórico ou do preço de fornecedor") preco_id!: string | null;
}

@ApiSchema({ name: "ParametrosDePrecos" })
export class ParametrosDePrecos {
  @ApiProperty({ type: String, enum: CONVENCOES, nullable: true }) convencao_decimal!: string | null;
  @ApiProperty({ type: String, enum: ["BRL"], nullable: true }) moeda!: string | null;
  @ApiProperty({ type: String, format: "uuid", nullable: true }) fornecedor_id!: string | null;
  @ApiProperty({ type: String, format: "date", nullable: true }) vigente_desde!: string | null;
  @ApiProperty({ type: "object", additionalProperties: { type: "string" } }) categorias!: Record<string, string>;
}

@ApiSchema({ name: "CategoriaDaPlanilha" })
export class CategoriaDaPlanilha {
  @ApiProperty({ description: "Chave usada no mapeamento (sem acento, minúscula; \"\" para vazia)" }) chave!: string;
  @texto("Como está na planilha; null: linhas sem categoria") valor!: string | null;
  @ApiProperty({ type: "integer" }) linhas!: number;
  @ApiProperty({ type: String, enum: CATEGORIAS, nullable: true, description: "Só sugestão: o revisor confirma" }) sugestao!: string | null;
  @ApiProperty({ type: String, enum: CATEGORIAS, nullable: true, description: "Associação confirmada" }) destino!: string | null;
}

@ApiSchema({ name: "PendenciaDoLote" })
export class PendenciaDoLote {
  @ApiProperty() campo!: string;
  @ApiProperty() mensagem!: string;
}

@ApiSchema({ name: "FornecedorParaAssociar" })
export class FornecedorParaAssociar {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() razao_social!: string;
  @texto() cnpj!: string | null;
}

@ApiSchema({ name: "ImportacaoDePrecos" })
export class ImportacaoDePrecos {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ enum: MODOS_PRECO.map((modo) => TIPO_DO_MODO[modo]) }) tipo!: string;
  @ApiProperty({ enum: MODOS_PRECO }) modo!: string;
  @ApiProperty({ enum: ["em_revisao", "confirmado"] }) estado!: string;
  @ApiProperty() nome_arquivo!: string;
  @ApiProperty({ enum: FORMATOS }) formato!: string;
  @ApiProperty({ description: "SHA-256 do arquivo, calculado no servidor" }) sha256!: string;
  @texto() aba!: string | null;
  @ApiProperty({ type: "integer", minimum: 1 }) linha_cabecalho!: number;
  @ApiProperty({ type: String, enum: SEPARADORES, nullable: true }) separador!: string | null;
  @ApiProperty({ type: "array", items: { type: "string", nullable: true } }) cabecalhos!: (string | null)[];
  @ApiProperty({ type: MapeamentoDePrecos }) mapeamento!: MapeamentoDePrecos;
  @ApiProperty({ type: [String] }) alertas!: string[];
  @ApiProperty({ type: "integer" }) total_linhas!: number;
  @ApiProperty({ type: ResultadoDaImportacao, nullable: true, description: "Só depois da confirmação. criados: preços cadastrados; atualizados: substituídos; ignorados: já cadastrados" })
  resultado!: ResultadoDaImportacao | null;
  @ApiProperty({ type: ParametrosDePrecos }) parametros!: ParametrosDePrecos;
  @ApiProperty({ type: [PendenciaDoLote], description: "O que falta escolher no lote antes de confirmar" }) pendencias_do_lote!: PendenciaDoLote[];
  @ApiProperty({ type: "array", items: { type: "string", enum: CATEGORIAS } }) categorias_destino!: string[];
  @ApiProperty({ type: [CategoriaDaPlanilha], description: "Categorias das linhas a gravar, com a associação ao destino" })
  categorias!: CategoriaDaPlanilha[];
  @ApiProperty({ type: [FornecedorParaAssociar], description: "Modo fornecedor: fornecedores da empresa; vazio no histórico" })
  fornecedores!: FornecedorParaAssociar[];
  @ApiProperty({ type: String, format: "date-time" }) criado_em!: string;
  @ApiProperty({ type: String, format: "date-time", nullable: true }) confirmado_em!: string | null;
  @ApiProperty({ type: ContagensDaImportacao }) contagens!: ContagensDaImportacao;
  @ApiProperty({ type: [LinhaDaImportacaoDePrecos] }) linhas!: LinhaDaImportacaoDePrecos[];
}
