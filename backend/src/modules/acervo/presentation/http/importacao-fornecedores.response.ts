import { ApiProperty, ApiSchema } from "@nestjs/swagger";
import { ACOES_DUPLICADO, CAMPOS_FORNECEDOR } from "../../domain/importacao-fornecedores";
import { FORMATOS, SEPARADORES } from "../../domain/importacao/planilha";

const CAMPOS = CAMPOS_FORNECEDOR.map(({ campo }) => campo);
const texto = (descricao?: string) => ApiProperty({ type: String, nullable: true, ...(descricao && { description: descricao }) });
const inteiro = () => ApiProperty({ type: "integer" });
const coluna = () => ApiProperty({ type: "integer", nullable: true, minimum: 0 });

@ApiSchema({ name: "CampoDaImportacao" })
export class CampoDaImportacao {
  @ApiProperty({ enum: CAMPOS }) campo!: string;
  @ApiProperty() rotulo!: string;
  @ApiProperty() obrigatorio!: boolean;
}

@ApiSchema({ name: "CabecalhoDaPlanilha" })
export class CabecalhoDaPlanilha {
  @ApiProperty({ type: "integer", minimum: 0, description: "Índice da coluna, a partir de 0" }) coluna!: number;
  @texto("Texto do cabeçalho; null quando a célula está vazia") nome!: string | null;
}

@ApiSchema({ name: "LinhaDaAmostra" })
export class LinhaDaAmostra {
  @ApiProperty({ type: "integer", description: "Número da linha na planilha" }) numero!: number;
  @ApiProperty({ type: "array", items: { type: "string", nullable: true } }) celulas!: (string | null)[];
}

@ApiSchema({ name: "MapeamentoDeFornecedores", description: "Campo -> índice da coluna (a partir de 0); null: não vem do arquivo" })
export class MapeamentoDeFornecedores {
  @coluna() razao_social!: number | null;
  @coluna() nome_fantasia!: number | null;
  @coluna() cnpj!: number | null;
  @coluna() contato!: number | null;
  @coluna() email!: number | null;
  @coluna() telefone!: number | null;
  @coluna() cidade!: number | null;
  @coluna() uf!: number | null;
  @coluna() ativo!: number | null;
}

@ApiSchema({ name: "LeituraDePlanilha" })
export class LeituraDePlanilha {
  @ApiProperty({ enum: FORMATOS }) formato!: string;
  @ApiProperty({ type: [String], description: "Abas do Excel; vazio no CSV" }) abas!: string[];
  @texto("Aba lida; null no CSV") aba!: string | null;
  @ApiProperty({ type: String, enum: SEPARADORES, nullable: true, description: "Separador do CSV; null no Excel" }) separador!: string | null;
  @ApiProperty({ type: "integer", minimum: 1 }) linha_cabecalho!: number;
  @ApiProperty({ type: [CabecalhoDaPlanilha] }) cabecalhos!: CabecalhoDaPlanilha[];
  @ApiProperty({ type: [LinhaDaAmostra], description: "Primeiras linhas de dados, com o texto original das células" })
  amostra!: LinhaDaAmostra[];
  @inteiro() total_linhas!: number;
  @ApiProperty({ type: MapeamentoDeFornecedores, description: "Mapeamento sugerido pelos cabeçalhos" }) mapeamento!: MapeamentoDeFornecedores;
  @ApiProperty({ type: [CampoDaImportacao] }) campos!: CampoDaImportacao[];
  @ApiProperty({ type: [String] }) alertas!: string[];
}

@ApiSchema({ name: "TextosDoFornecedorNaPlanilha", description: "Texto original das células de cada campo; null: vazia ou não mapeada" })
export class TextosDoFornecedorNaPlanilha {
  @texto() razao_social!: string | null;
  @texto() nome_fantasia!: string | null;
  @texto() cnpj!: string | null;
  @texto() contato!: string | null;
  @texto() email!: string | null;
  @texto() telefone!: string | null;
  @texto() cidade!: string | null;
  @texto() uf!: string | null;
  @texto() ativo!: string | null;
}

@ApiSchema({ name: "FornecedorDaPlanilha", description: "Valores interpretados (com as edições); null: não identificado" })
export class FornecedorDaPlanilha {
  @texto() razao_social!: string | null;
  @texto() nome_fantasia!: string | null;
  @texto("Só dígitos") cnpj!: string | null;
  @texto() contato!: string | null;
  @texto() email!: string | null;
  @texto() telefone!: string | null;
  @texto() cidade!: string | null;
  @texto() uf!: string | null;
  @ApiProperty({ type: Boolean, nullable: true }) ativo!: boolean | null;
}

@ApiSchema({ name: "FornecedorJaCadastrado" })
export class FornecedorJaCadastrado {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() razao_social!: string;
  @texto() nome_fantasia!: string | null;
  @texto() cnpj!: string | null;
  @texto() contato!: string | null;
  @texto() email!: string | null;
  @texto() telefone!: string | null;
  @texto() cidade!: string | null;
  @texto() uf!: string | null;
  @ApiProperty() ativo!: boolean;
}

@ApiSchema({ name: "MensagemDaImportacao" })
export class MensagemDaImportacao {
  @ApiProperty({ enum: ["erro", "alerta"] }) nivel!: string;
  @ApiProperty({ type: String, enum: CAMPOS, nullable: true }) campo!: string | null;
  @ApiProperty({ example: "Linha 12: razão social não informada." }) mensagem!: string;
}

@ApiSchema({ name: "LinhaDaImportacaoDeFornecedores" })
export class LinhaDaImportacaoDeFornecedores {
  @ApiProperty({ type: "integer", description: "Número da linha na planilha" }) numero!: number;
  @ApiProperty({ enum: ["novo", "duplicado", "erro", "alerta", "excluida"] }) status!: string;
  @ApiProperty({ description: "Impede a confirmação: erro, ou CNPJ já cadastrado sem escolher ignorar ou atualizar" }) pendente!: boolean;
  @ApiProperty() excluida!: boolean;
  @ApiProperty({ type: String, enum: ACOES_DUPLICADO, nullable: true }) acao!: string | null;
  @ApiProperty({ type: TextosDoFornecedorNaPlanilha }) original!: TextosDoFornecedorNaPlanilha;
  @ApiProperty({ type: FornecedorDaPlanilha }) valores!: FornecedorDaPlanilha;
  @ApiProperty({ type: "array", items: { type: "string", enum: CAMPOS }, description: "Campos editados na prévia" }) editados!: string[];
  @ApiProperty({ type: [MensagemDaImportacao] }) mensagens!: MensagemDaImportacao[];
  @ApiProperty({ type: FornecedorJaCadastrado, nullable: true, description: "Fornecedor da empresa com o mesmo CNPJ" })
  existente!: FornecedorJaCadastrado | null;
  @ApiProperty({ type: "array", items: { type: "string", enum: CAMPOS }, description: "Campos que a atualização mudaria" })
  alteracoes!: string[];
  @ApiProperty({ type: String, enum: ["criado", "atualizado", "ignorado", "excluida"], nullable: true }) resultado!: string | null;
  @ApiProperty({ type: String, format: "uuid", nullable: true }) fornecedor_id!: string | null;
}

@ApiSchema({ name: "ContagensDaImportacao" })
export class ContagensDaImportacao {
  @inteiro() total!: number;
  @inteiro() novos!: number;
  @inteiro() duplicados!: number;
  @inteiro() erros!: number;
  @inteiro() alertas!: number;
  @inteiro() excluidas!: number;
  @inteiro() pendentes!: number;
}

@ApiSchema({ name: "ResultadoDaImportacao" })
export class ResultadoDaImportacao {
  @inteiro() criados!: number;
  @inteiro() atualizados!: number;
  @inteiro() ignorados!: number;
  @inteiro() excluidas!: number;
}

@ApiSchema({ name: "ImportacaoDeFornecedores" })
export class ImportacaoDeFornecedores {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ enum: ["fornecedor"] }) tipo!: string;
  @ApiProperty({ enum: ["em_revisao", "confirmado"] }) estado!: string;
  @ApiProperty() nome_arquivo!: string;
  @ApiProperty({ enum: FORMATOS }) formato!: string;
  @ApiProperty({ description: "SHA-256 do arquivo, calculado no servidor" }) sha256!: string;
  @texto() aba!: string | null;
  @ApiProperty({ type: "integer", minimum: 1 }) linha_cabecalho!: number;
  @ApiProperty({ type: String, enum: SEPARADORES, nullable: true }) separador!: string | null;
  @ApiProperty({ type: "array", items: { type: "string", nullable: true } }) cabecalhos!: (string | null)[];
  @ApiProperty({ type: MapeamentoDeFornecedores }) mapeamento!: MapeamentoDeFornecedores;
  @ApiProperty({ type: [String] }) alertas!: string[];
  @inteiro() total_linhas!: number;
  @ApiProperty({ type: ResultadoDaImportacao, nullable: true, description: "Só depois da confirmação" })
  resultado!: ResultadoDaImportacao | null;
  @ApiProperty({ type: String, format: "date-time" }) criado_em!: string;
  @ApiProperty({ type: String, format: "date-time", nullable: true }) confirmado_em!: string | null;
  @ApiProperty({ type: ContagensDaImportacao }) contagens!: ContagensDaImportacao;
  @ApiProperty({ type: [LinhaDaImportacaoDeFornecedores] }) linhas!: LinhaDaImportacaoDeFornecedores[];
}
