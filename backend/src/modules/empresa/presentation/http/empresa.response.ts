import { ApiProperty } from "@nestjs/swagger";

export class UsuarioOut {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ type: String, nullable: true }) nome!: string | null;
}

export class EmpresaResumo {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() nome!: string;
  @ApiProperty() grupo!: string;
  @ApiProperty({ type: [String] }) permissoes!: string[];
}

export class MeOut {
  @ApiProperty({ type: UsuarioOut }) usuario!: UsuarioOut;
  @ApiProperty({ type: [EmpresaResumo] }) empresas!: EmpresaResumo[];
}

export class PlanoOut {
  @ApiProperty() codigo!: string;
  @ApiProperty() nome!: string;
  @ApiProperty({ type: "integer", nullable: true }) max_usuarios!: number | null;
}

export class EmpresaOut {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty() nome!: string;
  @ApiProperty({ type: String, nullable: true }) cnpj!: string | null;
}

export class EmpresaDetalhe extends EmpresaOut {
  @ApiProperty({ type: String, nullable: true }) cep!: string | null;
  @ApiProperty({ type: String, nullable: true }) logradouro!: string | null;
  @ApiProperty({ type: String, nullable: true }) numero!: string | null;
  @ApiProperty({ type: String, nullable: true }) complemento!: string | null;
  @ApiProperty({ type: String, nullable: true }) bairro!: string | null;
  @ApiProperty({ type: String, nullable: true }) cidade!: string | null;
  @ApiProperty({ type: String, nullable: true }) uf!: string | null;
  @ApiProperty() plano!: string;
  @ApiProperty() grupo!: string;
  @ApiProperty({ type: "integer", nullable: true }) max_usuarios!: number | null;
  @ApiProperty() pode_gerenciar_membros!: boolean;
}

export class MembroOut extends UsuarioOut {
  @ApiProperty({ format: "uuid" }) usuario_id!: string;
  @ApiProperty() grupo!: string;
  @ApiProperty() ativo!: boolean;
}
