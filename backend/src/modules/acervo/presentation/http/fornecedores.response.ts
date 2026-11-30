import { ApiProperty } from "@nestjs/swagger";

const texto = () => ApiProperty({ type: String, nullable: true });

export class FornecedorResumo {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() razao_social!: string;
  @texto() nome_fantasia!: string | null;
  @texto() cnpj!: string | null;
  @texto() cidade!: string | null;
  @texto() uf!: string | null;
  @ApiProperty() ativo!: boolean;
  @ApiProperty({ type: "integer" }) n_insumos!: number;
  @ApiProperty({ type: "integer" }) n_arquivos!: number;
}

export class PrecoFornecedor {
  @ApiProperty({ format: "uuid" }) insumo_id!: string;
  @texto() codigo!: string | null;
  @ApiProperty() descricao!: string;
  @ApiProperty() unidade!: string;
  @texto() codigo_no_fornecedor!: string | null;
  @texto() preco!: string | null;
  @ApiProperty({ type: String, format: "date" }) vigente_desde!: string;
}

export class FornecedorDetalhe extends FornecedorResumo {
  @texto() contato!: string | null;
  @texto() email!: string | null;
  @texto() telefone!: string | null;
  @ApiProperty({ type: [PrecoFornecedor] }) precos!: PrecoFornecedor[];
  @ApiProperty() pode_ver_precos!: boolean;
}
